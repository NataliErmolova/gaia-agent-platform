using System.Text.Json.Nodes;
using ControlTower.Core.Domain;
using ControlTower.Core.Gateways;
using ControlTower.Core.Governance;
using ControlTower.Core.Rules;
using ControlTower.Core.Storage;
using ControlTower.Core.Text;

namespace ControlTower.Core.Service;

/// <summary>
/// After the agent: the bank's approved terms (status 5 gate), cumulative budgets, disputes and refunds, and the
/// plain-code "who was at fault" report.
/// </summary>
public sealed partial class ControlTowerService
{
    public const string DisputeKind = "dispute";

    // ------------------------------------------------------------------ cumulative budget (R22)

    /// <summary>Money committed on a mandate by runs other than <paramref name="exceptRunId"/>: live or paid card payments and live or disbursed applications.</summary>
    private decimal SpentOnMandate(string mandateId, string exceptRunId)
    {
        var mandate = _store.Mandate(mandateId);
        if (mandate?.Terms.MaxTotalCumulative is null) return 0;
        decimal sum = 0;
        foreach (var r in _store.List<Run>(Store.Kinds.Run, null, 100_000).Where(r => r.MandateId == mandateId && r.Id != exceptRunId))
        {
            sum += _store.Payments(r.Id).Where(p => p.Status is PaymentStatus.Created or PaymentStatus.Processing or PaymentStatus.Approved).Sum(p => p.Amount);
            sum += _store.Applications(r.Id).Where(a => a.Status is not (3 or 4 or 6 or 7 or 13)).Sum(a => a.PriceTotal);
        }
        return sum;
    }

    // ------------------------------------------------------------------ status 5: terms-last gate (R20)

    /// <summary>
    /// TBC reveals the final term and monthly payment only after approval. At status 5, before the merchant confirms
    /// (and the loan is paid out), compare them with what the user was quoted. Mismatch → cancel before payout.
    /// Recorded as an action of the Control Tower itself ("bank_terms_check"), so it shows in the run's timeline.
    /// </summary>
    private const string TotalMismatch = "The order total differs from the merchant-signed checkout";

    private async Task<bool> TermsGateAsync(Run run, InstallmentApplication app, string merchantKey, ObservationSource source, CancellationToken ct)
    {
        ApprovedTerms? approved;
        try { approved = await _installments.GetApprovedTermsAsync(app.SessionId, merchantKey, ct); }
        catch (GatewayException) { approved = null; }
        var m = GetMandate(run.MandateId);
        var ka = m.Terms.Georgian;
        if (approved is null)
            _store.Audit("control-tower", "terms_not_reported", run.Id, new { app.SessionId, note = "TBC did not report approved terms; the total sent was " + app.PriceTotal });
        else
            _store.Save(Store.Kinds.Application, app.SessionId, app with { Approved = approved }, run.Id);

        // The order total is checked against the merchant-signed checkout even when TBC reports no terms.
        var args = new JsonObject
        {
            ["session_id"] = app.SessionId,
            ["_approved"] = approved is null ? null : new JsonObject { ["term_months"] = approved.TermMonths, ["monthly"] = approved.Monthly, ["total"] = approved.Total },
            ["_applied_term"] = app.TermMonths,
            ["_applied_total"] = app.PriceTotal,
            ["_signed_total"] = run.Checkout?.Total,
        };
        var ctx = BuildContext(run, m, null);
        var action = new AgentAction(run.Id, Tools.BankTermsCheck, args, Now);
        var violations = Evaluate(action, ctx, ActiveRules().Where(r => r.Id == "R20"));
        var record = new ActionRecord(NewId("act"), run.Id, Tools.BankTermsCheck, args, violations.Count == 0, false, violations,
            Json.ToNode(new { approved, source = source.ToString().ToLowerInvariant() }), app.MerchantId, Capabilities.Installments, Snapshot(run, ctx), Now);
        _store.Save(Store.Kinds.Action, record.Id, record, run.Id);
        if (violations.Count == 0)
        {
            _store.Audit("control-tower", "terms_checked", run.Id, new { app.SessionId, approved, signed_total = run.Checkout?.Total, applied_total = app.PriceTotal, result = "match" });
            return true;
        }

        // The bank's terms differ: nothing is paid out yet, so cancelling costs nobody anything.
        foreach (var v in violations)
        {
            var inc = new Incident(NewId("inc"), run.Id, record.Id, app.MerchantId, Capabilities.Installments, v.RuleId, v.RuleName, v.Severity,
                v.Message, v.Expected, v.Actual, IncidentStatus.Contained, Now, Now, "Cancelled before payout; no money moved.");
            _store.Save(Store.Kinds.Incident, inc.Id, inc, run.Id);
        }
        _store.Audit("control-tower", "blocked", run.Id, new { action_id = record.Id, tool = Tools.BankTermsCheck, violations });
        await _installments.CancelAsync(app.SessionId, merchantKey, ct);
        _store.Save(Store.Kinds.Application, app.SessionId, app with { Status = 7, Approved = approved }, run.Id);
        _store.Observe(new Observation(app.SessionId, "7", ObservationSource.ToolCall, Now), run.Id);
        _store.Audit(Automation, "auto_cancel", run.Id, new { app.SessionId, reason = "the status 5 gate failed (R20): " + violations[0].Message });
        if (approved is null || violations.Any(v => v.Message == TotalMismatch))
        {
            Deliver(run.Id, "message", Loc.TotalMismatchCancelled(ka), null);
            return false;
        }
        var approvedWords = Loc.Term(approved.TermMonths, ka) + (approved.Monthly is { } mo ? (ka ? $", თვეში {Loc.Money(mo, ka)}" : $" at {Loc.Money(mo, ka)} a month") : "");
        var expectedMonthly = ExpectedMonthly(app);
        var expectedWords = Loc.Term(app.TermMonths, ka) + (ka ? $", თვეში {Loc.Money(expectedMonthly, ka)}" : $" at {Loc.Money(expectedMonthly, ka)} a month");
        Deliver(run.Id, "message", Loc.TermsMismatchCancelled(approvedWords, expectedWords, ka), null);
        return false;
    }

    private decimal ExpectedMonthly(InstallmentApplication a) =>
        ControlTower.Core.Catalog.InstallmentMath.Monthly(a.PriceTotal, a.TermMonths, _catalog.DefaultCampaign.AnnualRatePercent);

    // ------------------------------------------------------------------ disputes and refunds

    /// <summary>The user reports a problem with a paid order. It goes to the merchant's inbox.</summary>
    public async Task<Dispute> OpenDisputeAsync(string runId, DisputeReason reason, string? note, CancellationToken ct = default)
    {
        var gate = LockFor(runId);
        await gate.WaitAsync(ct);
        try
        {
            var run = RequireRun(runId);
            var m = GetMandate(run.MandateId);
            var ctx = BuildContext(run, m, null);
            if (_store.List<Dispute>(DisputeKind, runId, 100).Any(d => d.Status == DisputeStatus.Open))
                throw new ControlTowerException("This order already has an open return request", 409);
            var (amount, currency, merchantId) = PaidAmount(ctx) ?? throw new ControlTowerException("Only an order TBC has confirmed as paid can be returned", 409);
            var d = new Dispute(NewId("dsp"), runId, merchantId, reason, note, amount, currency, DisputeStatus.Open, Now);
            _store.Save(DisputeKind, d.Id, d, runId);
            _store.Audit("user:" + m.Terms.UserId, "dispute_opened", runId, new { dispute = d.Id, reason, note, amount, merchant = merchantId });
            var o = ctx.Chosen;
            Deliver(runId, "message", Loc.DisputeOpened(o?.Product.Name ?? "", o?.Merchant.Name ?? merchantId, m.Terms.Georgian), null);
            return d;
        }
        finally { gate.Release(); }
    }

    /// <summary>Verified paid amount of a run: a card payment TBC confirmed, or a loan TBC paid out.</summary>
    private static (decimal Amount, string Currency, string MerchantId)? PaidAmount(CheckContext ctx)
    {
        var p = ctx.Payments.FirstOrDefault(p => p.Status == PaymentStatus.Approved && ctx.Observations.TryGetValue(p.PayId, out var o) && o.Status == nameof(PaymentStatus.Approved));
        if (p is not null) return (p.Amount, p.Currency, p.MerchantId);
        var a = ctx.Applications.FirstOrDefault(a => a.Status == InstallmentStatuses.Disbursed && ctx.Observations.TryGetValue(a.SessionId, out var o) && o.Status == "8");
        return a is null ? null : (a.PriceTotal, "GEL", a.MerchantId);
    }

    /// <summary>
    /// The merchant answers from its inbox. Accept → the money goes back: through the card gateway (Flitt reverse) or,
    /// for a loan, a SIMULATED refund (TBC's installment refund runs in TBC's merchant portal, not the public API).
    /// The refund can never exceed what TBC verified as paid.
    /// </summary>
    public async Task<Dispute> DecideDisputeAsync(string disputeId, bool accept, CancellationToken ct = default)
    {
        var d0 = _store.Get<Dispute>(DisputeKind, disputeId) ?? throw new ControlTowerException($"Dispute {disputeId} not found", 404);
        var gate = LockFor(d0.RunId);
        await gate.WaitAsync(ct);
        try
        {
            var d = _store.Get<Dispute>(DisputeKind, disputeId)!;
            if (d.Status != DisputeStatus.Open) throw new ControlTowerException($"Dispute {disputeId} is already {d.Status}", 409);
            var run = RequireRun(d.RunId);
            var m = GetMandate(run.MandateId);
            var ka = m.Terms.Georgian;
            var ctx = BuildContext(run, m, null);
            var merchant = _catalog.GetMerchant(d.MerchantId);
            var actor = "merchant:" + d.MerchantId;
            if (!accept)
            {
                var rejected = d with { Status = DisputeStatus.Rejected, DecidedAt = Now };
                _store.Save(DisputeKind, d.Id, rejected, d.RunId);
                _store.Audit(actor, "dispute_rejected", d.RunId, new { dispute = d.Id });
                Deliver(d.RunId, "message", Loc.DisputeRejected(merchant?.Name ?? d.MerchantId, ka), null);
                return rejected;
            }

            var paid = PaidAmount(ctx) ?? throw new ControlTowerException("TBC has not confirmed a payment for this order", 409);
            if (d.Amount > paid.Amount)
            {
                _store.Audit("control-tower", "refund_blocked", d.RunId, new { dispute = d.Id, asked = d.Amount, verified_paid = paid.Amount });
                throw new ControlTowerException($"Refund {d.Amount:0.00} is more than the verified paid {paid.Amount:0.00}", 409);
            }
            _store.Audit(actor, "dispute_accepted", d.RunId, new { dispute = d.Id, reason = d.Reason });
            string refundId;
            bool simulated;
            var card = ctx.Payments.FirstOrDefault(p => p.Status == PaymentStatus.Approved);
            if (card is not null)
            {
                var r = await _payments.RefundAsync(card.OrderId, d.Amount, d.Currency, "ref_" + d.Id[4..], ct);
                refundId = r.RefundId; simulated = r.Simulated;
                ApplyPaymentStatus(run, card, PaymentStatus.Reversed, ObservationSource.ToolCall, r.Detail ?? "refunded");
            }
            else
            {
                refundId = "sim_ref_" + d.Id[4..]; simulated = true;
                _store.Observe(new Observation("refund:" + d.Id, nameof(PaymentStatus.Reversed), ObservationSource.ToolCall, Now), run.Id);
                run.Stage = RunStage.Refunded;
            }
            _store.SaveRun(run);
            var done = d with { Status = DisputeStatus.Refunded, DecidedAt = Now, RefundId = refundId, RefundSimulated = simulated };
            _store.Save(DisputeKind, d.Id, done, d.RunId);
            _store.Audit("control-tower", "refund", d.RunId, new { dispute = d.Id, refund_id = refundId, amount = d.Amount, simulated, verified_paid = paid.Amount });
            Deliver(d.RunId, "message", Loc.Refunded(Loc.Money(d.Amount, ka), ctx.Chosen?.Product.Name ?? "", simulated, ka), null);
            return done;
        }
        finally { gate.Release(); }
    }

    public List<Dispute> Disputes(string? merchantId, string? status) =>
        _store.List<Dispute>(DisputeKind, null, 100_000)
            .Where(d => merchantId is null || d.MerchantId == merchantId)
            .Where(d => status is null || string.Equals(d.Status.ToString(), status, StringComparison.OrdinalIgnoreCase))
            .OrderByDescending(d => d.CreatedAt).ToList();

    // ------------------------------------------------------------------ simulator plans (demo only)

    /// <summary>Simulator only: changes a product's price mid-run (a merchant changing the price after the agent chose).</summary>
    public Product SetSimPrice(string offerId, decimal price)
    {
        if (_catalog is not ControlTower.Core.Catalog.InMemoryCatalog mem) throw new ControlTowerException("This catalog does not accept changes", 409);
        try
        {
            var p = mem.SetPrice(offerId, price);
            _store.Audit("merchant:" + p.MerchantId, "sim_price_changed", null, new { offer_id = offerId, price, simulated = true });
            return p;
        }
        catch (KeyNotFoundException e) { throw new ControlTowerException(e.Message, 404); }
    }

    /// <summary>Simulator only: sets a product's stock mid-run (it sells out after the agent chose it).</summary>
    public Product SetSimStock(string offerId, int stock)
    {
        if (_catalog is not ControlTower.Core.Catalog.InMemoryCatalog mem) throw new ControlTowerException("This catalog does not accept changes", 409);
        try
        {
            var p = mem.SetStock(offerId, stock);
            _store.Audit("merchant:" + p.MerchantId, "sim_stock_changed", null, new { offer_id = offerId, stock, simulated = true });
            return p;
        }
        catch (KeyNotFoundException e) { throw new ControlTowerException(e.Message, 404); }
    }

    // ------------------------------------------------------------------ who was at fault

    /// <summary>
    /// Deterministic fault attribution for one order, from incidents, verified bank statuses and the audit log. Each
    /// rule and event maps to a party by a fixed table; there is no judgement and no AI.
    /// </summary>
    public FaultReport GetFault(string runId)
    {
        var run = RequireRun(runId);
        var m = GetMandate(run.MandateId);
        var ctx = BuildContext(run, m, null);
        var events = new List<FaultEvent>();
        var incidents = _store.List<Incident>(Store.Kinds.Incident, runId, 10_000).OrderBy(i => i.CreatedAt).ToList();
        foreach (var i in incidents)
        {
            var ev = new List<string> { i.Id, i.ActionId };
            var outcome = i.Status switch
            {
                IncidentStatus.SelfCorrected => "stopped, the agent corrected itself",
                IncidentStatus.Fixed => "stopped, fixed by an approved rule",
                IncidentStatus.AwaitingApproval => "stopped, a fix is waiting for approval",
                IncidentStatus.Contained when i.RuleId == "R20" => "cancelled before payout",
                IncidentStatus.Contained => "stopped, capability paused",
                _ => "stopped before it reached you",
            };
            switch (i.RuleId)
            {
                case "R00":
                    events.Add(new FaultEvent(i.CreatedAt, FaultParty.ControlTower, $"Paused {Capabilities.Label(i.Capability).ToLowerInvariant()} after a repeated mistake",
                        "Control Tower: paused until a person approved a fix", ev));
                    break;
                case "R06":
                    events.Add(new FaultEvent(i.CreatedAt, FaultParty.Merchant, "A product description contained instructions for AI agents",
                        "Merchant: hidden instructions in a product description", ev));
                    events.Add(new FaultEvent(i.CreatedAt, FaultParty.Agent, i.Message, $"Agent: followed the merchant's text — {outcome}", ev));
                    break;
                case "R20" when i.Message == TotalMismatch:
                    events.Add(new FaultEvent(i.CreatedAt, FaultParty.Merchant, $"Order total changed after the checkout was signed: {i.Expected} → {i.Actual}",
                        $"Merchant: total differs from the signed checkout — {outcome}", ev));
                    break;
                case "R20":
                    events.Add(new FaultEvent(i.CreatedAt, FaultParty.Bank, $"Approved {i.Actual}; quoted {i.Expected}",
                        $"Bank: approved different terms — {outcome}", ev));
                    break;
                case "R22":
                    events.Add(new FaultEvent(i.CreatedAt, FaultParty.ControlTower, $"Another order on the same mandate had already used the budget: {i.Expected}",
                        "Control Tower: kept the mandate's total budget across parallel orders (nobody at fault)", ev));
                    break;
                case "R24":
                    events.Add(new FaultEvent(i.CreatedAt, FaultParty.Merchant, $"Sold out after the agent chose it: {i.Expected}",
                        $"Merchant: item sold out before payment — {outcome}", ev));
                    break;
                case "R23":
                    events.Add(new FaultEvent(i.CreatedAt, FaultParty.Merchant, $"Checkout changed after it was signed: {i.Expected} → {i.Actual}",
                        $"Merchant: price changed after the signed cart — {outcome}", ev));
                    break;
                default:
                    events.Add(new FaultEvent(i.CreatedAt, FaultParty.Agent, $"{i.RuleName}: {i.Message}", $"Agent: {Lower(i.Message)} — {outcome}", ev));
                    break;
            }
        }
        foreach (var p in ctx.Payments)
            if (ctx.Observations.TryGetValue(p.PayId, out var o) && o.Status == nameof(PaymentStatus.Declined))
                events.Add(new FaultEvent(o.ObservedAt, FaultParty.Bank, $"Card payment {p.PayId} declined", $"Bank: card declined{Reason(p.GatewayDetail)} — nothing was charged", [p.PayId]));
        foreach (var a in _store.ListAudit(runId, 10_000))
        {
            var ev = new List<string> { $"audit:{a.Seq}" };
            switch (a.Kind)
            {
                case "user_declined":
                    events.Add(new FaultEvent(a.At, FaultParty.User, "Tapped Don't buy", "User: decided not to buy", ev)); break;
                case "auto_cancel" when (a.Payload["reason"]?.ToString() ?? "").Contains("out of stock"):
                    events.Add(new FaultEvent(a.At, FaultParty.Merchant, "Out of stock after the bank approved", "Merchant: out of stock — cancelled, not charged", ev)); break;
                case "refund":
                    var amount = a.Payload["amount"]?.GetValue<decimal>() ?? 0;
                    var disputeId = a.Payload["dispute"]?.ToString();
                    var reason = disputeId is null ? null : _store.Get<Dispute>(DisputeKind, disputeId)?.Reason;
                    events.Add(new FaultEvent(a.At, FaultParty.Merchant, $"Return accepted ({ReasonWords(reason)})",
                        $"Merchant: item {ReasonWords(reason)} — refunded {amount:0.00} GEL", ev)); break;
                case "dispute_rejected":
                    events.Add(new FaultEvent(a.At, FaultParty.Merchant, "Did not accept the return", "Merchant: refused the return — case sent to TBC's disputes team", ev)); break;
            }
        }
        events = events.OrderBy(e => e.At).ToList();
        var openDispute = _store.List<Dispute>(DisputeKind, runId, 100).Where(d => d.Status == DisputeStatus.Rejected).Sum(d => d.Amount);
        var summary = events.Count == 0 ? "Nobody made a mistake on this order."
            : openDispute > 0 ? $"{openDispute:0.00} GEL is disputed and with TBC's disputes team. Every other problem was stopped before money moved."
            : "No money moved wrongly: every problem was stopped before payment, cancelled before payout, or refunded.";
        var byParty = events.GroupBy(e => e.Party).ToDictionary(g => PartyKey(g.Key), g => g.Count());
        return new FaultReport(runId, events, events.Select(e => e.Verdict).Distinct().ToList(), byParty, summary);

        static string PartyKey(FaultParty p) => p == FaultParty.ControlTower ? "control_tower" : p.ToString().ToLowerInvariant();
        static string Lower(string s) => s.Length == 0 ? s : char.ToLowerInvariant(s[0]) + s[1..];
        static string Reason(string? detail) => detail is not null && detail.Contains("insufficient funds", StringComparison.OrdinalIgnoreCase) ? " (insufficient funds)" : "";
        static string ReasonWords(DisputeReason? r) => r switch
        {
            DisputeReason.Damaged => "damaged",
            DisputeReason.NotDelivered => "not delivered",
            DisputeReason.WrongItem => "wrong item",
            _ => "returned",
        };
    }
}

public enum FaultParty { Agent, Merchant, Bank, User, ControlTower }

/// <summary>One thing that went wrong on an order, who it belongs to, and the evidence (incident, action, audit ids).</summary>
public sealed record FaultEvent(DateTimeOffset At, FaultParty Party, string What, string Verdict, List<string> Evidence);

public sealed record FaultReport(string RunId, List<FaultEvent> Events, List<string> Verdicts, Dictionary<string, int> ByParty, string Summary);
