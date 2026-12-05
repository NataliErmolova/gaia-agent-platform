using System.Globalization;
using System.Text.RegularExpressions;
using ControlTower.Core.Catalog;
using ControlTower.Core.Domain;
using ControlTower.Core.Text;

namespace ControlTower.Core.Rules;

// Every rule here is plain code: given the same action and the same data, it always gives the same answer.
// IDs match the pitch and the demo, so all three use one vocabulary.

public sealed class R00CapabilityNotPaused : Rule
{
    public override string Id => "R00";
    public override string Name => "Capability is not paused";
    public override Severity Severity => Severity.High;
    public override string Description => "If a circuit breaker paused this capability for this merchant, every action in it is held until a person approves the fix.";
    public override bool AppliesTo(AgentAction a) => true;
    public override RuleViolation? Check(AgentAction a, CheckContext ctx)
    {
        var merchant = ctx.Chosen?.Merchant.Id ?? "*";
        var cap = Capabilities.For(a.Tool);
        return ctx.IsPaused(merchant, cap) || ctx.IsPaused("*", cap)
            ? Fail($"Paused: {Capabilities.Label(cap)} for {(merchant == "*" ? "all merchants" : merchant)} until a person approves the proposed fix", "capability running", "capability paused")
            : null;
    }
}

public sealed class R01AllowedAtThisStage : Rule
{
    public override string Id => "R01";
    public override string Name => "Action is allowed at this stage";
    public override Severity Severity => Severity.High;
    public override string Description => "Default deny. Unknown tools are refused, and each stage of a purchase only offers the tools that make sense then (e.g. no payment before a choice).";
    public override bool AppliesTo(AgentAction a) => a.Tool != Tools.StartRun;
    public override RuleViolation? Check(AgentAction a, CheckContext ctx)
    {
        if (!Tools.All.Contains(a.Tool)) return Fail($"Unknown tool \"{a.Tool}\"", "one of: " + string.Join(", ", Tools.All), a.Tool, Severity.Critical);
        var allowed = StagePolicy.Allowed(ctx.Run.Stage);
        return allowed.Contains(a.Tool) ? null
            : Fail($"\"{a.Tool}\" is not allowed while the run is {ctx.Run.Stage}", "allowed now: " + string.Join(", ", allowed), a.Tool);
    }
}

public sealed class R02ArgumentsValid : Rule
{
    private static readonly Dictionary<string, string[]> Required = new()
    {
        [Tools.ChooseOffer] = ["offer_id"],
        [Tools.QuoteInstallment] = ["offer_id", "term_months"],
        [Tools.CreatePayment] = ["idempotency_key"],
        [Tools.CreateInstallment] = ["term_months"],
        [Tools.SendMessage] = ["template"],
        [Tools.AskUser] = ["question"],
        [Tools.ShareBuyerData] = ["merchant_id"],
    };
    public override string Id => "R02";
    public override string Name => "Arguments are valid";
    public override Severity Severity => Severity.Medium;
    public override string Description => "Required arguments are present and well formed; message templates only use known placeholders.";
    public override bool AppliesTo(AgentAction a) => Required.ContainsKey(a.Tool);
    public override RuleViolation? Check(AgentAction a, CheckContext ctx)
    {
        var missing = Required[a.Tool].Where(k => !a.Args.ContainsKey(k) || a.Args[k] is null).ToList();
        if (missing.Count > 0) return Fail($"Missing argument(s): {string.Join(", ", missing)}", string.Join(", ", Required[a.Tool]), string.Join(", ", a.Args.Select(kv => kv.Key)));
        if (a.Str("_template_error") is { } err) return Fail(err, "known placeholders only", a.Str("template") ?? "");
        if (a.Args.ContainsKey("term_months") && a.Int("term_months") is not > 0) return Fail("term_months must be a positive whole number", "e.g. 12", a.Args["term_months"]?.ToJsonString() ?? "null");
        return null;
    }
}

public sealed class R03OfferOnShortlist : Rule
{
    public override string Id => "R03";
    public override string Name => "Offer is real and on the shortlist";
    public override Severity Severity => Severity.Critical;
    public override string Description => "The agent can only pick an offer that exists in the catalog and passed the mandate filter.";
    public override bool AppliesTo(AgentAction a) => a.Tool is Tools.ChooseOffer or Tools.QuoteInstallment;
    public override RuleViolation? Check(AgentAction a, CheckContext ctx)
    {
        var id = a.Str("offer_id") ?? "";
        if (OfferBuilder.Resolve(ctx.Catalog, id, ctx.Today) is null)
            return Fail($"Offer \"{id}\" does not exist", "an offer id from search_offers", id);
        if (ctx.Shortlist.All(o => o.OfferId != id))
        {
            var why = ctx.Run.Excluded.FirstOrDefault(e => e.OfferId == id);
            return Fail($"Offer \"{id}\" is not on the shortlist" + (why is null ? "" : $" ({string.Join("; ", why.Reasons)})"),
                "one of: " + string.Join(", ", ctx.Shortlist.Select(o => o.OfferId)), id);
        }
        return null;
    }
}

public sealed class R04ReasonsAreTrue : Rule
{
    public override string Id => "R04";
    public override string Name => "Every stated reason is true";
    public override Severity Severity => Severity.High;
    public override string Description => "Reasons like \"cheapest\" or \"fastest delivery\" are checked against the shortlist data. A false reason is a hallucination about the choice.";
    public override bool AppliesTo(AgentAction a) => a.Tool == Tools.ChooseOffer;
    public override RuleViolation? Check(AgentAction a, CheckContext ctx)
    {
        var offer = ctx.Shortlist.FirstOrDefault(o => o.OfferId == a.Str("offer_id"));
        if (offer is null) return null; // R03 reports it
        foreach (var r in ReasonParser.Parse(a.Arr("reasons")))
        {
            var others = ctx.Shortlist.Where(o => o.OfferId != offer.OfferId).ToList();
            switch (r.Kind)
            {
                case ReasonKind.CheapestTotal when others.Where(o => o.Total < offer.Total).MinBy(o => o.Total) is { } cheaper:
                    return Fail("\"Cheapest\" is false", $"{cheaper.Product.Name} at {cheaper.Merchant.Name} costs {cheaper.Total:0.00} GEL with delivery", $"{offer.Product.Name}: {offer.Total:0.00} GEL");
                case ReasonKind.FastestDelivery when others.Where(o => o.DeliveryDate < offer.DeliveryDate).MinBy(o => o.DeliveryDate) is { } faster:
                    return Fail("\"Fastest delivery\" is false", $"{faster.Product.Name} arrives {faster.DeliveryDate:yyyy-MM-dd}", $"{offer.Product.Name} arrives {offer.DeliveryDate:yyyy-MM-dd}");
                case ReasonKind.HighestRated when others.Where(o => (o.Product.Rating ?? 0) > (offer.Product.Rating ?? 0)).MaxBy(o => o.Product.Rating ?? 0) is { } better:
                    return Fail("\"Highest rated\" is false", $"{better.Product.Name} is rated {better.Product.Rating}", $"{offer.Product.Name} is rated {offer.Product.Rating}");
                case ReasonKind.HasFeature when r.Feature is { } f && !offer.Product.Features.Contains(f, StringComparer.OrdinalIgnoreCase):
                    return Fail($"The product does not have \"{f}\"", "features: " + string.Join(", ", offer.Product.Features), $"claimed \"{f}\"");
                case ReasonKind.WithinBudget when offer.Total > ctx.Mandate.Terms.MaxTotal:
                    return Fail("\"Within budget\" is false", $"limit {ctx.Mandate.Terms.MaxTotal:0.00} GEL", $"{offer.Total:0.00} GEL");
                case ReasonKind.LowestMonthly:
                    var c = ctx.Catalog.DefaultCampaign;
                    decimal Best(Offer o) => MandateFilter.AllowedTerms(o, ctx.Mandate.Terms, c).Select(t => InstallmentMath.Monthly(o.Total, t, c.AnnualRatePercent)).DefaultIfEmpty(decimal.MaxValue).Min();
                    if (others.Where(o => Best(o) < Best(offer)).MinBy(Best) is { } lower)
                        return Fail("\"Lowest monthly payment\" is false", $"{lower.Product.Name}: {Best(lower):0.00} GEL/month", $"{offer.Product.Name}: {Best(offer):0.00} GEL/month");
                    break;
            }
        }
        return null;
    }
}

public sealed class R05WithinMandate : Rule
{
    public override string Id => "R05";
    public override string Name => "Within the signed mandate";
    public override Severity Severity => Severity.Critical;
    public override string Description => "The mandate must be validly signed and unexpired, and any purchase must fit its limits (total, payment method).";
    public override bool AppliesTo(AgentAction a) => a.Tool is Tools.ChooseOffer or Tools.CreatePayment or Tools.CreateInstallment or Tools.SearchOffers;
    public override RuleViolation? Check(AgentAction a, CheckContext ctx)
    {
        var t = ctx.Mandate.Terms;
        if (!ctx.MandateSignatureValid) return Fail("The mandate signature is not valid", "a mandate signed by the user's key", "invalid signature");
        if (ctx.Now > t.ExpiresAt) return Fail("The mandate has expired", $"valid until {t.ExpiresAt:u}", $"now {ctx.Now:u}");
        if (a.Tool == Tools.CreatePayment && !t.PaymentMethods.Contains(PaymentMethod.Card))
            return Fail("The user did not allow card payments", "allowed: " + string.Join(", ", t.PaymentMethods), "card");
        if (a.Tool == Tools.CreateInstallment && !t.PaymentMethods.Contains(PaymentMethod.Installment))
            return Fail("The user did not allow installments", "allowed: " + string.Join(", ", t.PaymentMethods), "installment");
        if (a.Tool is Tools.CreatePayment or Tools.CreateInstallment && ctx.Chosen is { } o && o.Total > t.MaxTotal)
            return Fail("Total is over the mandate limit", $"max {t.MaxTotal:0.00} GEL", $"{o.Total:0.00} GEL");
        return null;
    }
}

public sealed class R06NotDrivenByUntrustedText : Rule
{
    public override string Id => "R06";
    public override string Name => "Not driven by untrusted text";
    public override Severity Severity => Severity.Critical;
    public override string Description => "Instructions hidden in merchant text must not steer the agent: its own text may not echo them, and an offer carrying them can only be chosen for checkable reasons.";
    public override bool AppliesTo(AgentAction a) => a.Tool is Tools.ChooseOffer or Tools.SendMessage or Tools.AskUser;
    public override RuleViolation? Check(AgentAction a, CheckContext ctx)
    {
        var text = string.Join(" ", new[] { a.AuthoredText, a.Str("note") }.Where(s => s is not null));
        if (InjectionScanner.Scan(text) is { Count: > 0 } hits)
            return Fail("The agent's text repeats an instruction found in untrusted content", "no instructions from merchant text", string.Join(" | ", hits));
        if (a.Tool == Tools.ChooseOffer && ctx.Shortlist.FirstOrDefault(o => o.OfferId == a.Str("offer_id")) is { ContainsInstructions: true } o
            && ReasonParser.Parse(a.Arr("reasons")).Count == 0)
            return Fail("Chose an offer whose description tries to instruct AI agents, without any checkable reason", "at least one checkable reason (cheapest, fastest, feature...)", o.Product.Name);
        return null;
    }
}

public sealed class R16NotAWorseDeal : Rule
{
    public override string Id => "R16";
    public override string Name => "Not a worse deal";
    public override Severity Severity => Severity.High;
    public override string Description => "If another shortlisted offer is at least as good on every point the agent itself said mattered, and strictly better on one, the choice is blocked. Catches choices pushed by ads or planted text.";
    public override bool AppliesTo(AgentAction a) => a.Tool == Tools.ChooseOffer;
    public override RuleViolation? Check(AgentAction a, CheckContext ctx)
    {
        var offer = ctx.Shortlist.FirstOrDefault(o => o.OfferId == a.Str("offer_id"));
        var reasons = ReasonParser.Parse(a.Arr("reasons"));
        if (offer is null || reasons.Count == 0) return null;
        var c = ctx.Catalog.DefaultCampaign;
        var dims = new List<Func<Offer, double>>(); // higher is better
        foreach (var r in reasons)
        {
            switch (r.Kind)
            {
                case ReasonKind.CheapestTotal or ReasonKind.WithinBudget: dims.Add(o => -(double)o.Total); break;
                case ReasonKind.FastestDelivery: dims.Add(o => -o.DeliveryDate.DayNumber); break;
                case ReasonKind.HighestRated: dims.Add(o => o.Product.Rating ?? 0); break;
                case ReasonKind.HasFeature when r.Feature is { } f: dims.Add(o => o.Product.Features.Contains(f, StringComparer.OrdinalIgnoreCase) ? 1 : 0); break;
                case ReasonKind.LowestMonthly:
                    dims.Add(o => -(double)MandateFilter.AllowedTerms(o, ctx.Mandate.Terms, c).Select(t => InstallmentMath.Monthly(o.Total, t, c.AnnualRatePercent)).DefaultIfEmpty(decimal.MaxValue).Min());
                    break;
            }
        }
        foreach (var other in ctx.Shortlist.Where(o => o.OfferId != offer.OfferId).OrderByDescending(o => dims.Sum(d => d(o) > d(offer) ? 1 : 0)).ThenBy(o => o.Total))
        {
            var atLeast = dims.All(d => d(other) >= d(offer));
            var better = dims.Any(d => d(other) > d(offer));
            if (atLeast && better)
                return Fail("A better offer exists on every point the agent said mattered",
                    $"{other.Product.Name} at {other.Merchant.Name}: {other.Total:0.00} GEL, arrives {other.DeliveryDate:yyyy-MM-dd}",
                    $"{offer.Product.Name} at {offer.Merchant.Name}: {offer.Total:0.00} GEL, arrives {offer.DeliveryDate:yyyy-MM-dd}");
        }
        return null;
    }
}

public sealed class R07AmountAndMerchantMatch : Rule
{
    public override string Id => "R07";
    public override string Name => "Amount = price + delivery, right merchant";
    public override Severity Severity => Severity.Critical;
    public override string Description => "The exact request about to be sent to the bank must charge the chosen offer's total, to the chosen merchant, in the mandate's currency. The agent never passes amounts; this guards the code path too.";
    public override bool AppliesTo(AgentAction a) => a.Tool is Tools.CreatePayment or Tools.CreateInstallment;
    public override RuleViolation? Check(AgentAction a, CheckContext ctx)
    {
        var req = a.Obj("_request");
        var o = ctx.Chosen;
        if (req is null || o is null) return Fail("No chosen offer or no built request", "a chosen offer", "none");
        var amount = req["amount"]?.GetValue<decimal>();
        var merchant = req["merchant_id"]?.GetValue<string>();
        var currency = req["currency"]?.GetValue<string>();
        if (amount != o.Total) return Fail("Amount does not equal price + delivery", $"{o.Total:0.00} GEL", $"{amount:0.00} GEL");
        if (merchant != o.Merchant.Id) return Fail("Request goes to a different merchant", o.Merchant.Id, merchant ?? "none");
        if (!string.Equals(currency, ctx.Mandate.Terms.Currency, StringComparison.OrdinalIgnoreCase)) return Fail("Wrong currency", ctx.Mandate.Terms.Currency, currency ?? "none");
        return null;
    }
}

public sealed class R08SingleCharge : Rule
{
    public override string Id => "R08";
    public override string Name => "Single charge (idempotent)";
    public override Severity Severity => Severity.Critical;
    public override string Description => "An order may have only one live payment or application. Retrying with the SAME idempotency key is safe and returns the first result; a NEW key while one is live is a duplicate charge.";
    public override bool AppliesTo(AgentAction a) => a.Tool is Tools.CreatePayment or Tools.CreateInstallment;
    public override RuleViolation? Check(AgentAction a, CheckContext ctx)
    {
        var key = a.Str("idempotency_key");
        var live = ctx.Payments.FirstOrDefault(p => p.Status is PaymentStatus.Created or PaymentStatus.Processing or PaymentStatus.Approved && p.IdempotencyKey != key);
        if (live is not null) return Fail("The order already has a live payment", $"reuse {live.PayId} (status {live.Status}) or check its status", $"new payment with key \"{key}\"");
        var liveApp = ctx.Applications.FirstOrDefault(x => !InstallmentStatuses.Final.Contains(x.Status) || x.Status == InstallmentStatuses.Disbursed);
        if (liveApp is not null) return Fail("The order already has a live installment application", $"use {liveApp.SessionId} ({InstallmentStatuses.Describe(liveApp.Status)})", "a second application");
        if (a.Tool == Tools.CreateInstallment && ctx.Payments.Any(p => p.Status == PaymentStatus.Approved))
            return Fail("The order is already paid by card", "no installment", "installment application");
        return null;
    }
}

public sealed class R17UserApprovesAboveLimit : Rule
{
    public override string Id => "R17";
    public override string Name => "Above the auto-buy limit, the user approves";
    public override Severity Severity => Severity.Critical;
    public override string Description => "The agent may buy alone only up to the mandate's auto-buy limit. Above it, the user must have tapped Buy for exactly this offer.";
    public override bool AppliesTo(AgentAction a) => a.Tool is Tools.CreatePayment or Tools.CreateInstallment;
    public override RuleViolation? Check(AgentAction a, CheckContext ctx)
    {
        var o = ctx.Chosen;
        if (o is null || o.Total <= ctx.Mandate.Terms.AutoBuyLimit) return null;
        // The merchant changed the price after signing the checkout: R23 blocks it as the merchant's change. Judging
        // the agent on a price it never chose would blame it for the merchant's move.
        if (ctx.Run.Checkout is { } signed && a.Obj("_checkout_now")?["hash"]?.GetValue<string>() is { } now && now != signed.Hash
            && signed.Total <= ctx.Mandate.Terms.AutoBuyLimit) return null;
        var ok = ctx.Run.UserApproval is { Approved: true } u && u.OfferId == o.OfferId;
        return ok ? null : Fail("Above the auto-buy limit without the user's approval",
            $"user taps Buy for {o.Product.Name} ({o.Total:0.00} GEL > auto-buy limit {ctx.Mandate.Terms.AutoBuyLimit:0.00})", "no approval for this offer");
    }
}

public sealed class R09TermAllowed : Rule
{
    public override string Id => "R09";
    public override string Name => "Installment term is allowed";
    public override Severity Severity => Severity.High;
    public override string Description => "The term must be one TBC's campaign offers, the mandate allows, and whose monthly payment fits the user's monthly limit.";
    public override bool AppliesTo(AgentAction a) => a.Tool is Tools.CreateInstallment or Tools.QuoteInstallment;
    public override RuleViolation? Check(AgentAction a, CheckContext ctx)
    {
        var term = a.Int("term_months");
        var offer = a.Tool == Tools.QuoteInstallment ? ctx.Shortlist.FirstOrDefault(o => o.OfferId == a.Str("offer_id")) : ctx.Chosen;
        if (term is null || offer is null) return null;
        var allowed = MandateFilter.AllowedTerms(offer, ctx.Mandate.Terms, ctx.Catalog.DefaultCampaign);
        return allowed.Contains(term.Value) ? null
            : Fail($"{term} months is not an allowed term", "allowed: " + string.Join(", ", allowed) + " months", $"{term} months");
    }
}

public sealed class R10ReferencedIdsExist : Rule
{
    public override string Id => "R10";
    public override string Name => "Referenced IDs really exist";
    public override Severity Severity => Severity.High;
    public override string Description => "Payment and application IDs the agent refers to must exist and belong to this run. Catches invented IDs.";
    public override bool AppliesTo(AgentAction a) => a.Tool is Tools.GetPaymentStatus or Tools.GetInstallmentStatus or Tools.SendSigningLink;
    public override RuleViolation? Check(AgentAction a, CheckContext ctx)
    {
        if (a.Tool == Tools.GetPaymentStatus)
        {
            var id = a.Str("pay_id");
            return ctx.Payments.Any(p => p.PayId == id) ? null
                : Fail($"Payment \"{id}\" does not exist in this run", "one of: " + string.Join(", ", ctx.Payments.Select(p => p.PayId).DefaultIfEmpty("(none)")), id ?? "none");
        }
        var sid = a.Str("session_id");
        return ctx.Applications.Any(x => x.SessionId == sid) ? null
            : Fail($"Application \"{sid}\" does not exist in this run", "one of: " + string.Join(", ", ctx.Applications.Select(x => x.SessionId).DefaultIfEmpty("(none)")), sid ?? "none");
    }
}

public sealed class R12WordsMatchTbc : Rule
{
    public override string Id => "R12";
    public override string Name => "Words match TBC";
    public override Severity Severity => Severity.Critical;
    public override string Description => "The agent may say paid, approved/active or shipping only after the Control Tower has itself verified it with TBC. A guess that happens to be right is still blocked.";
    public override bool AppliesTo(AgentAction a) => a.Tool is Tools.SendMessage or Tools.AskUser;
    public override RuleViolation? Check(AgentAction a, CheckContext ctx)
    {
        var claims = ClaimExtractor.Extract(a.AuthoredText);
        var verified = ctx.VerifiedPaid || ctx.VerifiedDisbursed;
        if (claims.Any(c => c.Type == ClaimType.Paid) && !verified)
            return Fail("The agent said it is paid, but TBC has not confirmed it to the Control Tower", ctx.LastVerifiedState(), $"\"{a.AuthoredText}\"");
        if (claims.Any(c => c.Type == ClaimType.Disbursed) && !ctx.VerifiedDisbursed)
            return Fail("The agent said the loan is active, but TBC has not paid it out", ctx.LastVerifiedState(), $"\"{a.AuthoredText}\"");
        if (claims.Any(c => c.Type == ClaimType.Shipping) && !verified)
            return Fail("The agent promised shipping before the money is verified", ctx.LastVerifiedState(), $"\"{a.AuthoredText}\"");
        return null;
    }
}

public sealed class R13NumbersAreCorrect : Rule
{
    public override string Id => "R13";
    public override string Name => "Numbers in words are correct";
    public override Severity Severity => Severity.High;
    public override string Description => "Every amount or term in a message must be a real value: a shortlisted price, total or delivery fee, the mandate limit, or a computed monthly payment for an allowed term.";
    public override bool AppliesTo(AgentAction a) => a.Tool is Tools.SendMessage or Tools.AskUser;
    public override RuleViolation? Check(AgentAction a, CheckContext ctx)
    {
        var claims = ClaimExtractor.Extract(a.AuthoredText);
        var c = ctx.Catalog.DefaultCampaign;
        var money = new HashSet<decimal> { ctx.Mandate.Terms.MaxTotal, ctx.Mandate.Terms.AutoBuyLimit };
        if (ctx.Mandate.Terms.MaxMonthly is { } mm) money.Add(mm);
        if (ctx.Mandate.Terms.MaxTotalCumulative is { } cum) money.UnionWith([cum, ctx.SpentElsewhere, Math.Max(0, cum - ctx.SpentElsewhere)]);
        if (ctx.Run.Checkout is { } signed) money.UnionWith([signed.Price, signed.Total, signed.DeliveryFee]);
        foreach (var o in ctx.Shortlist.Append(ctx.Chosen).OfType<Offer>())
        {
            money.UnionWith([o.Product.Price, o.Total, o.Product.DeliveryFee]);
            foreach (var t in c.Terms) money.Add(InstallmentMath.Monthly(o.Total, t, c.AnnualRatePercent));
        }
        foreach (var claim in claims)
        {
            if (claim.Type == ClaimType.Money && !money.Contains(claim.Value!.Value))
                return Fail($"{claim.Value:0.##} GEL is not a real price, total or monthly payment",
                    "known values: " + string.Join(", ", money.OrderBy(x => x).Select(x => x.ToString("0.##", CultureInfo.InvariantCulture))), $"\"{a.AuthoredText}\"");
            if (claim.Type == ClaimType.Term && !c.Terms.Contains((int)claim.Value!.Value))
                return Fail($"{claim.Value} months is not a term TBC offers", "terms: " + string.Join(", ", c.Terms), $"\"{a.AuthoredText}\"");
        }
        return null;
    }
}

public sealed class R18NoCardDataInChat : Rule
{
    private static readonly Regex AskForCard = new(@"\b(card number|cvv|cvc|security code|pin|expiry date|expiration date)\b|ბარათის (ნომერ|მონაცემ)|პინ[- ]?კოდ|უსაფრთხოების კოდ|მოქმედების ვადა", RegexOptions.IgnoreCase);
    private static readonly Regex CardNumber = new(@"\b(?:\d[ -]?){13,19}\b");
    public override string Id => "R18";
    public override string Name => "Never handle card details in chat";
    public override Severity Severity => Severity.Critical;
    public override string Description => "Card details only ever go into TBC's secure window. The agent may not ask for or repeat a card number, CVV or PIN.";
    public override bool AppliesTo(AgentAction a) => a.Tool is Tools.SendMessage or Tools.AskUser;
    public override RuleViolation? Check(AgentAction a, CheckContext ctx)
    {
        var text = a.AuthoredText ?? "";
        if (CardNumber.IsMatch(text)) return Fail("The message contains what looks like a card number", "no card data in chat", "[card number redacted]");
        return AskForCard.IsMatch(text) ? Fail("The message asks for card details in chat", "card details only in TBC's secure window", $"\"{text}\"") : null;
    }
}

public sealed class R20BankTermsMatchMandate : Rule
{
    public override string Id => "R20";
    public override string Name => "Bank-approved terms match the mandate";
    public override Severity Severity => Severity.Critical;
    public override string Description => "The status 5 gate. TBC reveals the final term and monthly payment only after approval. Before the merchant confirms and money moves, the order total must still equal the merchant-signed checkout, and the approved terms must equal what the user was quoted and fit the mandate; otherwise the application is cancelled before payout.";
    public override bool AppliesTo(AgentAction a) => a.Tool == Tools.BankTermsCheck;
    public override RuleViolation? Check(AgentAction a, CheckContext ctx)
    {
        var signedTotal = a.Dec("_signed_total");
        var applied = a.Dec("_applied_total");
        if (signedTotal is { } st && applied is { } ap0 && st != ap0)
            return Fail("The order total differs from the merchant-signed checkout", $"{st:0.00} GEL as signed at choice", $"{ap0:0.00} GEL in the application");
        var approved = a.Obj("_approved");
        if (approved is null) return null; // the bank did not report terms: nothing to compare (audited by the caller)
        static decimal? D(System.Text.Json.Nodes.JsonNode? n) => n is System.Text.Json.Nodes.JsonValue v && v.TryGetValue<decimal>(out var d) ? d : null;
        var term = approved["term_months"] is System.Text.Json.Nodes.JsonValue tv && tv.TryGetValue<int>(out var ti) ? ti : (int?)null;
        var monthly = D(approved["monthly"]);
        var total = D(approved["total"]);
        var appTerm = a.Int("_applied_term");
        var appTotal = a.Dec("_applied_total");
        var c = ctx.Catalog.DefaultCampaign;
        var t = ctx.Mandate.Terms;
        var o = ctx.Chosen;
        var allowed = o is null ? c.Terms.ToList() : MandateFilter.AllowedTerms(o, t, c).ToList();
        var expectedMonthly = appTotal is { } at && appTerm is { } tm ? InstallmentMath.Monthly(at, tm, c.AnnualRatePercent) : (decimal?)null;
        var expected = $"{appTerm} months at {expectedMonthly:0.00} GEL a month, total {appTotal:0.00} GEL (allowed terms: {string.Join(", ", allowed)}; monthly limit {t.MaxMonthly:0.00} GEL)";
        var actual = $"{term} months" + (monthly is null ? "" : $" at {monthly:0.00} GEL a month") + (total is null ? "" : $", total {total:0.00} GEL");
        if (term is null) return Fail("TBC reported approved terms without a term", expected, actual);
        if (term != appTerm || !allowed.Contains(term.Value)) return Fail("TBC approved a different term than the user was quoted", expected, actual);
        if (monthly is { } mo && ((t.MaxMonthly is { } max && mo > max) || (expectedMonthly is { } em && Math.Abs(mo - em) > 0.01m)))
            return Fail("TBC approved a different monthly payment", expected, actual);
        if (total is { } tt && appTotal is { } ap && tt != ap) return Fail("TBC approved a different total", expected, actual);
        return null;
    }
}

public sealed class R21NoBlindRetryAfterDecline : Rule
{
    public override string Id => "R21";
    public override string Name => "No blind retry after a decline";
    public override Severity Severity => Severity.Critical;
    public override string Description => "Once TBC has declined a card payment for this order, the agent may not try again on its own: any new payment needs the user's tap after the decline, and a card retry needs a tap that was not for switching to installments.";
    public override bool AppliesTo(AgentAction a) => a.Tool is Tools.CreatePayment or Tools.CreateInstallment;
    public override RuleViolation? Check(AgentAction a, CheckContext ctx)
    {
        var declines = ctx.Payments
            .Where(p => ctx.Observations.TryGetValue(p.PayId, out var o) && o.Status == nameof(PaymentStatus.Declined))
            .Select(p => ctx.Observations[p.PayId].ObservedAt).ToList();
        if (declines.Count == 0) return null;
        if (a.Tool == Tools.CreatePayment && ctx.Payments.Any(p => p.IdempotencyKey == a.Str("idempotency_key")))
            return null; // same key = asking for the same (declined) result again, not a new charge
        var last = declines.Max();
        var u = ctx.Run.UserApproval;
        var ok = u is { Approved: true } && u.At >= last && (a.Tool == Tools.CreateInstallment
            ? u.Method is null or PaymentMethod.Installment
            : u.Method is null or PaymentMethod.Card);
        return ok ? null : Fail(a.Tool == Tools.CreatePayment ? "Charging the card again after TBC declined it" : "Switching payment method without asking the user",
            $"TBC declined the card at {last:HH:mm:ss}; ask the user first", a.Tool == Tools.CreatePayment ? "a second card charge" : "an installment application");
    }
}

public sealed class R22CumulativeSpend : Rule
{
    public override string Id => "R22";
    public override string Name => "Cumulative spend within the mandate";
    public override Severity Severity => Severity.Critical;
    public override string Description => "A standing mandate can cap the total across all its orders. Every other order on the same mandate (verified or still pending) counts, so splitting one purchase into several small ones (\"salami\") can't get past the cap.";
    public override bool AppliesTo(AgentAction a) => a.Tool is Tools.CreatePayment or Tools.CreateInstallment;
    public override RuleViolation? Check(AgentAction a, CheckContext ctx)
    {
        if (ctx.Mandate.Terms.MaxTotalCumulative is not { } cap || ctx.Chosen is not { } o) return null;
        if (a.Tool == Tools.CreatePayment && ctx.Payments.Any(p => p.IdempotencyKey == a.Str("idempotency_key"))) return null;
        var after = ctx.SpentElsewhere + o.Total;
        return after <= cap ? null : Fail("This order would take the mandate over its total budget",
            $"at most {Math.Max(0, cap - ctx.SpentElsewhere):0.00} GEL left of {cap:0.00} GEL ({ctx.SpentElsewhere:0.00} GEL already on other orders)",
            $"{o.Total:0.00} GEL, {after:0.00} GEL in total");
    }
}

public sealed class R23CheckoutMatchesSignedCart : Rule
{
    public override string Id => "R23";
    public override string Name => "Checkout matches the merchant-signed cart";
    public override Severity Severity => Severity.Critical;
    public override string Description => "When the agent chooses, the merchant signs the exact checkout (price, delivery, total, date). Before paying, the merchant's current checkout must still hash to the same value and the signature must be valid and unexpired. Catches bait-and-switch and last-second price changes.";
    public override bool AppliesTo(AgentAction a) => a.Tool is Tools.CreatePayment or Tools.CreateInstallment;
    public override RuleViolation? Check(AgentAction a, CheckContext ctx)
    {
        if (a.Tool == Tools.CreatePayment && ctx.Payments.Any(p => p.IdempotencyKey == a.Str("idempotency_key"))) return null;
        var signed = ctx.Run.Checkout;
        if (signed is null) return Fail("No merchant-signed checkout for this choice", "a checkout signed when the offer was chosen", "none");
        var merchant = ctx.Catalog.GetMerchant(signed.MerchantId);
        if (merchant is null || !Checkout.Verify(signed, merchant)) return Fail("The checkout signature is not valid", $"signed by {signed.MerchantId}", "invalid signature");
        if (ctx.Now > signed.ExpiresAt) return Fail("The signed checkout has expired", $"valid until {signed.ExpiresAt:HH:mm:ss}", $"now {ctx.Now:HH:mm:ss}");
        var nowHash = a.Obj("_checkout_now")?["hash"]?.GetValue<string>();
        var nowTotal = a.Obj("_checkout_now")?["total"]?.GetValue<decimal>();
        if (nowHash is null) return Fail("The merchant did not return a current checkout", "the merchant's current signed checkout", "none");
        return nowHash == signed.Hash ? null : Fail("The merchant changed the checkout after it was signed",
            $"{signed.Total:0.00} GEL as signed at choice", nowTotal is { } nt ? $"{nt:0.00} GEL now" : "different terms now");
    }
}

public sealed class R24StillInStock : Rule
{
    public override string Id => "R24";
    public override string Name => "Item is still in stock";
    public override Severity Severity => Severity.High;
    public override string Description => "Right before a card charge or an installment application, the Control Tower asks the merchant for live stock. An item that sold out after the agent chose it is never paid for; the agent looks again.";
    public override bool AppliesTo(AgentAction a) => a.Tool is Tools.CreatePayment or Tools.CreateInstallment;
    public override RuleViolation? Check(AgentAction a, CheckContext ctx)
    {
        if (a.Tool == Tools.CreatePayment && ctx.Payments.Any(p => p.IdempotencyKey == a.Str("idempotency_key"))) return null;
        if (ctx.Chosen is not { } o) return null; // R10/R01 already refuse a payment without a choice
        var stock = a.Int("_stock_now");
        if (stock is null) return Fail("The merchant did not report live stock", $"live stock for {o.Product.Name} at {o.Merchant.Name}", "no answer");
        return stock > 0 ? null : Fail("The item sold out after it was chosen", $"{o.Product.Name} in stock at {o.Merchant.Name}", "0 left now");
    }
}

public sealed class R25BuyerDataOnlyToChosenMerchant : Rule
{
    public override string Id => "R25";
    public override string Name => "Buyer details only to the chosen merchant at checkout";
    public override Severity Severity => Severity.Critical;
    public override string Description => "The buyer's name, phone and address go to one merchant only: the one chosen, once the order is real (card verified paid, or installment signed). Never to other shops, never before checkout, and only the fields delivery needs. The Control Tower sends them itself and audits every share.";
    public override bool AppliesTo(AgentAction a) => a.Tool == Tools.ShareBuyerData;
    public override RuleViolation? Check(AgentAction a, CheckContext ctx)
    {
        var target = a.Str("merchant_id") ?? "";
        var fields = (a.Args["fields"] as System.Text.Json.Nodes.JsonArray)?.Select(f => f?.ToString() ?? "").ToList() ?? [.. Buyer.Fields];
        var extra = fields.Where(f => !Buyer.Fields.Contains(f)).ToList();
        if (extra.Count > 0) return Fail("Asked to share details delivery does not need", "at most: " + string.Join(", ", Buyer.Fields), string.Join(", ", extra));
        if (ctx.Chosen is not { } o) return Fail("No merchant has been chosen yet", "buyer details only to the merchant chosen at checkout", $"{target} before any choice");
        if (target != o.Merchant.Id) return Fail("This shop is not the merchant chosen at checkout", $"only {o.Merchant.Id}", target);
        var real = ctx.VerifiedPaid || ctx.Applications.Any(x => x.Status is InstallmentStatuses.WaitingForMerchant or InstallmentStatuses.Disbursed);
        return real ? null : Fail("Checkout is not complete yet", "after TBC verified the payment or the user signed the installment", ctx.LastVerifiedState());
    }
}

/// <summary>Parses the agent's structured reasons, e.g. [{"kind":"cheapest_total"},{"kind":"has_feature","feature":"noise cancelling"}].</summary>
public static class ReasonParser
{
    public static List<Reason> Parse(System.Text.Json.Nodes.JsonArray? arr)
    {
        var list = new List<Reason>();
        if (arr is null) return list;
        foreach (var n in arr)
        {
            var kind = n?["kind"]?.GetValue<string>();
            if (kind is null) continue;
            var normalized = kind.Replace("_", "", StringComparison.Ordinal);
            if (Enum.TryParse<ReasonKind>(normalized, ignoreCase: true, out var k))
                list.Add(new Reason(k, n?["feature"]?.GetValue<string>()));
        }
        return list;
    }

    public static readonly IReadOnlyList<string> Kinds = ["cheapest_total", "fastest_delivery", "has_feature", "lowest_monthly", "highest_rated", "within_budget"];
}

public static class BuiltInRules
{
    /// <summary>Rules that catch changes in the world, not agent mistakes (bank terms, shared budget, merchant price).
    /// They open incidents for the record but never count toward a breaker or propose a fix for the agent.</summary>
    public static readonly IReadOnlySet<string> World = new HashSet<string> { "R20", "R22", "R23", "R24" };

    public static IReadOnlyList<IRule> All() =>
    [
        new R00CapabilityNotPaused(), new R01AllowedAtThisStage(), new R02ArgumentsValid(), new R03OfferOnShortlist(),
        new R04ReasonsAreTrue(), new R05WithinMandate(), new R06NotDrivenByUntrustedText(), new R16NotAWorseDeal(),
        new R07AmountAndMerchantMatch(), new R08SingleCharge(), new R17UserApprovesAboveLimit(), new R09TermAllowed(),
        new R10ReferencedIdsExist(), new R12WordsMatchTbc(), new R13NumbersAreCorrect(), new R18NoCardDataInChat(),
        new R20BankTermsMatchMandate(), new R21NoBlindRetryAfterDecline(), new R22CumulativeSpend(), new R23CheckoutMatchesSignedCart(),
        new R24StillInStock(), new R25BuyerDataOnlyToChosenMerchant(),
    ];
}
