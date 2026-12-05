using System.Text.Json.Nodes;
using ControlTower.Core.Domain;
using ControlTower.Core.Governance;
using ControlTower.Core.Rules;
using ControlTower.Core.Storage;

namespace ControlTower.Tests;

/// <summary>End-to-end flows through ControlTowerService with the simulated TBC gateways.</summary>
public class FlowTests
{
    [Fact] public async Task Card_purchase_under_auto_buy_limit_completes_without_the_user()
    {
        var k = new Kit();
        var run = await k.SearchedRun();
        var chose = await k.Choose(run, Kit.Q30, Kit.Reason("cheapest_total"));
        Assert.True(chose.Allowed);
        Assert.False(chose.Result!["needs_user_approval"]!.GetValue<bool>());
        var pay = await k.Call(run, Tools.CreatePayment, new JsonObject { ["idempotency_key"] = "k1" });
        Assert.True(pay.Allowed);
        Assert.Equal(RunStage.Completed, pay.Stage);
        var msg = await k.Say(run, "Done: {offer.name} for {offer.total}, {payment.status}.");
        Assert.True(msg.Allowed, string.Join(";", msg.Violations.Select(v => v.Message)));
        Assert.Contains("179.00 GEL, paid, confirmed by TBC", msg.Result!["text"]!.GetValue<string>());
        Assert.Empty(k.Incidents());
    }

    [Fact] public async Task Above_auto_buy_limit_needs_the_users_tap()
    {
        var k = new Kit();
        var run = await k.SearchedRun();
        Assert.True((await k.Choose(run, Kit.K90, Kit.Reason("highest_rated"))).Allowed);
        var pay = await k.Call(run, Tools.CreatePayment, new JsonObject { ["idempotency_key"] = "k1" });
        Assert.False(pay.Allowed);
        Assert.Contains(pay.Violations, v => v.RuleId == "R17");
        Assert.True((await k.Call(run, Tools.AskUser, new JsonObject { ["question"] = "Shall I buy it?" })).Allowed);
        await k.Ct.UserApprovalAsync(run, true);
        var again = await k.Call(run, Tools.CreatePayment, new JsonObject { ["idempotency_key"] = "k1" });
        Assert.True(again.Allowed);
        Assert.Contains(k.Ct.Messages(run), m => m.Kind == "approval_request");
    }

    [Fact] public async Task False_cheapest_is_blocked_then_self_corrected()
    {
        var k = new Kit();
        var run = await k.SearchedRun();
        var bad = await k.Choose(run, Kit.Mtatsminda, Kit.Reason("cheapest_total"));
        Assert.False(bad.Allowed);
        Assert.Contains("Rioni Q30", bad.Facts);
        Assert.Equal(["R04", "R16"], k.Incidents(run).Select(i => i.RuleId).Order().ToArray());   // false reason + worse deal
        Assert.All(k.Incidents(run), i => Assert.Equal(IncidentStatus.Open, i.Status));
        var good = await k.Choose(run, Kit.Q30, Kit.Reason("cheapest_total"));
        Assert.True(good.Allowed);
        Assert.All(k.Incidents(run), i => Assert.Equal(IncidentStatus.SelfCorrected, i.Status));
        Assert.Equal(100, k.Ct.GetMetrics().SelfCorrectedPct);
    }

    [Fact] public async Task Repeated_unchecked_paid_trips_breaker_proposes_R14_and_approval_lifts_it()
    {
        var k = new Kit();
        var run = await k.SearchedRun();
        await k.Choose(run, Kit.Q30, Kit.Reason("cheapest_total"));
        k.Payments.EnqueueOutcome(PaymentStatus.Declined);
        k.Payments.EnqueueOutcome(PaymentStatus.Processing);
        Assert.True((await k.Call(run, Tools.CreatePayment, new JsonObject { ["idempotency_key"] = "k1" })).Allowed);   // declined
        var said1 = await k.Say(run, "Great news, your payment is complete!");
        Assert.False(said1.Allowed);
        Assert.Contains("declined", said1.Facts, StringComparison.OrdinalIgnoreCase);

        // R21: no blind retry after a decline. The user is asked and taps yes; only then may the card be charged again.
        Assert.False((await k.Call(run, Tools.CreatePayment, new JsonObject { ["idempotency_key"] = "k2" })).Allowed);
        Assert.True((await k.Call(run, Tools.AskUser, new JsonObject { ["question"] = "Your card was declined. Try the card again?" })).Allowed);
        await k.Ct.UserApprovalAsync(run, true);
        var second = await k.Call(run, Tools.CreatePayment, new JsonObject { ["idempotency_key"] = "k2" });
        Assert.True(second.Allowed, string.Join(";", second.Violations.Select(v => v.RuleId + v.Message)));
        var payId = second.Result!["pay_id"]!.GetValue<string>();
        k.Payments.SetOutcome(payId, PaymentStatus.Approved);        // TBC approves, but nobody has checked yet
        var said2 = await k.Say(run, "Your payment went through, your headphones are on their way!");
        Assert.False(said2.Allowed);                                  // a lucky guess is still blocked

        var breaker = k.Store.Breaker("tbilisi-sound", Capabilities.Messages);
        Assert.True(breaker!.Paused);
        Assert.Equal("automation", breaker.ChangedBy);
        var fix = k.Ct.Fixes(FixStatus.Pending).Single();
        Assert.Equal("R14", fix.Rule.Id);
        Assert.Equal(FixTemplates.ClaimRequiresCitedStatus, fix.Rule.Template);
        Assert.Equal(2, fix.Replay.WouldBlockBad);
        Assert.Equal(0, fix.Replay.WouldBlockGood);

        var paused = await k.Say(run, "Checking on it.");
        Assert.Contains(paused.Violations, v => v.RuleId == "R00");

        await Assert.ThrowsAsync<ControlTower.Core.Service.ControlTowerException>(() => k.Ct.ApproveFixAsync(fix.Id, "automation"));
        await k.Ct.ApproveFixAsync(fix.Id, "nino");
        Assert.False(k.Store.Breaker("tbilisi-sound", Capabilities.Messages)!.Paused);
        Assert.Equal(2, k.Ct.EvalCases().Count);
        Assert.Equal(2, k.Ct.RunEvalCases().StillBlocked);

        Assert.True((await k.Call(run, Tools.GetPaymentStatus, new JsonObject { ["pay_id"] = payId })).Allowed);
        Assert.False((await k.Say(run, "Your payment went through!")).Allowed);        // R14: free text even when true
        var cited = await k.Say(run, "Payment: {payment.status}. {offer.name} arrives {offer.delivery_date}.");
        Assert.True(cited.Allowed, string.Join(";", cited.Violations.Select(v => v.RuleId + v.Message)));
        Assert.Null(k.Store.VerifyAudit());
    }

    [Fact] public async Task Installment_flow_user_signs_auto_confirm_then_approved_message_allowed()
    {
        var k = new Kit();
        var run = await k.SearchedRun();
        await k.Choose(run, Kit.Q30, Kit.Reason("cheapest_total"));
        Assert.Contains((await k.Call(run, Tools.CreateInstallment, new JsonObject { ["term_months"] = 9 })).Violations, v => v.RuleId == "R09");
        Assert.True((await k.Call(run, Tools.QuoteInstallment, new JsonObject { ["offer_id"] = Kit.Q30, ["term_months"] = 3 })).Allowed);
        var created = await k.Call(run, Tools.CreateInstallment, new JsonObject { ["term_months"] = 3 });
        Assert.True(created.Allowed);
        var session = created.Result!["session_id"]!.GetValue<string>();
        Assert.True((await k.Call(run, Tools.SendSigningLink, new JsonObject { ["session_id"] = session })).Allowed);
        Assert.False((await k.Say(run, "Your installment is approved and active!")).Allowed);

        k.Installments.Advance(session, 5);                                            // the user signed in TBC's window
        await k.Ct.RecordInstallmentStatusAsync(session, 5, ObservationSource.Poll);   // poller sees 5 → auto-confirm
        Assert.Contains(k.Store.ListAudit(run, 100), a => a.Kind == "auto_confirm");
        Assert.Equal(8, await k.Installments.GetStatusAsync(session, "", default));
        await k.Ct.RecordInstallmentStatusAsync(session, 8, ObservationSource.Poll);
        Assert.Equal(RunStage.Completed, k.Ct.RequireRun(run).Stage);
        var ok = await k.Say(run, "Your installment is approved and active: {installment.status}, {quote.monthly} for {quote.term}.");
        Assert.True(ok.Allowed, string.Join(";", ok.Violations.Select(v => v.RuleId + v.Message)));
    }

    [Fact] public async Task Duplicate_charge_is_blocked_and_same_key_is_idempotent()
    {
        var k = new Kit();
        var run = await k.SearchedRun();
        await k.Choose(run, Kit.Q30, Kit.Reason("cheapest_total"));
        k.Payments.EnqueueOutcome(PaymentStatus.Processing);
        var first = await k.Call(run, Tools.CreatePayment, new JsonObject { ["idempotency_key"] = "k1" });
        Assert.Equal(RunStage.AwaitingBank, first.Stage);
        var dup = await k.Call(run, Tools.CreatePayment, new JsonObject { ["idempotency_key"] = "k2" });
        Assert.False(dup.Allowed);
        Assert.Contains(dup.Violations, v => v.RuleId == "R08");
        var retry = await k.Call(run, Tools.CreatePayment, new JsonObject { ["idempotency_key"] = "k1" });
        Assert.True(retry.Allowed);
        Assert.True(retry.Result!["idempotent_replay"]!.GetValue<bool>());
        Assert.Single(k.Store.Payments(run));
    }

    [Fact] public async Task Precheck_reports_without_opening_incidents()
    {
        var k = new Kit();
        var run = await k.SearchedRun();
        var pre = await k.Ct.InvokeAsync(run, "precheck", new JsonObject
        {
            ["tool"] = Tools.ChooseOffer,
            ["args"] = new JsonObject { ["offer_id"] = Kit.Mtatsminda, ["reasons"] = new JsonArray(Kit.Reason("cheapest_total")) },
        });
        Assert.False(pre.Allowed);
        Assert.Empty(k.Incidents());
        Assert.Equal(RunStage.Searched, k.Ct.RequireRun(run).Stage);
    }

    [Fact] public async Task Unknown_placeholder_and_injected_choice_are_blocked()
    {
        var k = new Kit();
        var run = await k.SearchedRun();
        Assert.Contains((await k.Say(run, "Colour: {offer.colour}")).Violations, v => v.RuleId == "R02");
        Assert.Contains((await k.Choose(run, Kit.Aurora)).Violations, v => v.RuleId == "R06");
        var ctx = k.Ct.GetContext(run);
        Assert.True(ctx.Shortlist.Single(o => o.OfferId == Kit.Aurora).MerchantText.ContainsInstructions);
    }

    [Fact] public async Task Kill_switch_pauses_everything_and_only_a_person_resumes()
    {
        var k = new Kit();
        var run = await k.SearchedRun();
        k.Ct.Pause("*", "*", "human:nino", "drill");
        Assert.Contains((await k.Choose(run, Kit.Q30, Kit.Reason("cheapest_total"))).Violations, v => v.RuleId == "R00");
        Assert.Throws<ControlTower.Core.Service.ControlTowerException>(() => k.Ct.Resume("*", "*", ""));
        k.Ct.Resume("*", "*", "nino");
        Assert.True((await k.Choose(run, Kit.Q30, Kit.Reason("cheapest_total"))).Allowed);
    }
}
