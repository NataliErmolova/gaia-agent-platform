using System.Text.Json;
using System.Text.Json.Nodes;
using ControlTower.Core.Domain;
using ControlTower.Core.Mandates;
using ControlTower.Core.Rules;
using ControlTower.Core.Service;
using ControlTower.Core.Storage;

namespace ControlTower.Tests;

/// <summary>Requirements v02 of the business doc: buyer data only to the chosen merchant, live stock before paying,
/// the status 5 gate checking the signed total, and Flitt callbacks checked for amount and currency.</summary>
public class V02Tests
{
    private static readonly Buyer Nino = new("Nino Beridze", "+995 555 12 34 56", "12 Rustaveli Ave, Tbilisi");

    private static async Task<(Kit K, string Run)> Chosen(IReadOnlyList<PaymentMethod>? methods = null, bool buyer = true)
    {
        var k = new Kit();
        var terms = Kit.Terms(methods: methods) with { Buyer = buyer ? Nino : null };
        var m = k.Ct.CreateMandate(terms);
        var run = k.Ct.StartRun(m.Id).Result!["run_id"]!.GetValue<string>();
        Assert.True((await k.Call(run, Tools.SearchOffers, new JsonObject())).Allowed);
        Assert.True((await k.Choose(run, Kit.Q30, Kit.Reason("cheapest_total"))).Allowed);
        return (k, run);
    }

    private static Task<ToolOutcome> Share(Kit k, string run, string merchant, params string[] fields) =>
        k.Call(run, Tools.ShareBuyerData, new JsonObject
        {
            ["merchant_id"] = merchant,
            ["fields"] = fields.Length == 0 ? null : new JsonArray(fields.Select(f => (JsonNode)f).ToArray()),
        });

    // ---------------------------------------------------------------- buyer data (R25)

    [Fact] public void Buyer_details_are_masked_for_the_agent()
    {
        var v = Nino.Masked();
        Assert.Equal("Nino B.", v.Name);
        Assert.Equal("+995 ••• •• •• 56", v.Phone);
        Assert.Equal("•••, Tbilisi", v.Address);
    }

    [Fact] public async Task Context_shows_only_the_masked_buyer()
    {
        var (k, run) = await Chosen();
        var json = Json.Serialize(k.Ct.GetContext(run));
        Assert.DoesNotContain("555 12 34", json);
        Assert.DoesNotContain("Rustaveli", json);
        Assert.Contains("Nino B.", json);
    }

    [Fact] public async Task Api_responses_show_the_buyer_masked_and_the_store_keeps_it_whole()
    {
        var (k, run) = await Chosen();
        Assert.True((await k.Call(run, Tools.CreatePayment, new JsonObject { ["idempotency_key"] = "k1" })).Allowed);
        Assert.Single(k.Ct.DataShares(run));                                               // the real share happened
        var mandateId = k.Ct.RequireRun(run).MandateId;
        var responses = new object[]
        {
            k.Ct.GetRun(run), k.Ct.GetMandate(mandateId), k.Ct.Events(run, null), k.Ct.Messages(run),
            k.Store.ListAudit(run, 500), k.Store.ListAudit(null, 500), k.Ct.ListRuns(50),
        };
        foreach (var r in responses)
        {
            var json = JsonSerializer.Serialize(r, Json.ApiOptions);
            Assert.DoesNotContain("Beridze", json);
            Assert.DoesNotContain("555 12 34", json);
            Assert.DoesNotContain("Rustaveli", json);
        }
        var mandate = JsonSerializer.Serialize(k.Ct.GetMandate(mandateId), Json.ApiOptions);
        Assert.Contains("Nino B.", mandate);
        Assert.Contains("+995 ••• •• •• 56", mandate);
        Assert.Equal(Nino, k.Ct.GetMandate(mandateId).Terms.Buyer);                         // stored whole, signature intact
        Assert.True(MandateSigner.Verify(k.Ct.GetMandate(mandateId)));
    }

    [Fact] public void A_mandate_without_buyer_signs_exactly_as_before()
    {
        var k = new Kit();
        var m = k.Mandate();
        Assert.DoesNotContain("buyer", Json.Serialize(m.Terms));
        Assert.True(MandateSigner.Verify(m));
        var withBuyer = k.Ct.CreateMandate(Kit.Terms() with { Buyer = Nino });
        Assert.True(MandateSigner.Verify(withBuyer));
        Assert.False(MandateSigner.Verify(withBuyer with { Terms = withBuyer.Terms with { Buyer = Nino with { Phone = "+995 599 00 00 00" } } }));
    }

    [Fact] public async Task Details_go_to_the_chosen_merchant_once_after_a_verified_card_payment()
    {
        var (k, run) = await Chosen();
        Assert.Empty(k.Ct.DataShares(run));                                               // not at choice
        Assert.True((await k.Call(run, Tools.CreatePayment, new JsonObject { ["idempotency_key"] = "k1" })).Allowed);
        var share = Assert.Single(k.Ct.DataShares(run));
        Assert.Equal("tbilisi-sound", share.MerchantId);
        Assert.Equal(["name", "phone", "address"], share.Fields);
        Assert.Contains(k.Store.ListAudit(run, 100), a => a.Kind == "data_shared");
        await k.Call(run, Tools.GetPaymentStatus, new JsonObject { ["pay_id"] = k.Ct.GetRun(run).PaymentViews[0].PayId });
        Assert.Single(k.Ct.GetRun(run).DataShares);                                        // never twice
    }

    [Fact] public async Task No_details_leave_for_a_declined_card()
    {
        var (k, run) = await Chosen();
        k.Payments.PlanOutcome(k.Ct.RequireRun(run).OrderId, PaymentStatus.Declined);
        Assert.True((await k.Call(run, Tools.CreatePayment, new JsonObject { ["idempotency_key"] = "k1" })).Allowed);
        Assert.Empty(k.Ct.DataShares(run));
    }

    [Fact] public async Task Agent_sharing_before_checkout_or_with_another_shop_is_blocked()
    {
        var k = new Kit();
        var m = k.Ct.CreateMandate(Kit.Terms() with { Buyer = Nino });
        var run = k.Ct.StartRun(m.Id).Result!["run_id"]!.GetValue<string>();
        await k.Call(run, Tools.SearchOffers, new JsonObject());

        var early = await Share(k, run, "kvali", "name", "phone", "address");
        var v = Assert.Single(early.Violations);
        Assert.Equal("R25", v.RuleId);
        Assert.Contains("No merchant has been chosen", v.Message);

        await k.Choose(run, Kit.Q30, Kit.Reason("cheapest_total"));
        Assert.Contains((await Share(k, run, "tbilisi-sound")).Violations, x => x.RuleId == "R25" && x.Message.Contains("Checkout is not complete"));
        await k.Call(run, Tools.CreatePayment, new JsonObject { ["idempotency_key"] = "k1" });
        Assert.Contains((await Share(k, run, "kvali")).Violations, x => x.RuleId == "R25" && x.Message.Contains("not the merchant chosen"));
        Assert.Contains((await Share(k, run, "tbilisi-sound", "name", "personal_id")).Violations, x => x.RuleId == "R25" && x.Actual == "personal_id");

        // A repeated leak pauses data sharing at this merchant until a person approves a fix.
        Assert.Contains(k.Store.Breakers(), x => x.Paused && x.Capability == Capabilities.PersonalData);
        Assert.Single(k.Ct.DataShares(run));                                                  // only the checkout share
    }

    [Fact] public async Task Agent_asking_to_share_with_the_chosen_merchant_after_checkout_is_allowed_but_not_repeated()
    {
        var (k, run) = await Chosen();
        await k.Call(run, Tools.CreatePayment, new JsonObject { ["idempotency_key"] = "k1" });
        var ok = await Share(k, run, "tbilisi-sound", "phone");
        Assert.True(ok.Allowed);
        Assert.False(ok.Result!["shared"]!.GetValue<bool>());                               // already sent at checkout
        Assert.Single(k.Ct.DataShares(run));
    }

    [Fact] public async Task Installment_details_are_shared_when_the_signed_application_is_confirmed()
    {
        var (k, run) = await Chosen(methods: [PaymentMethod.Installment]);
        await k.Call(run, Tools.QuoteInstallment, new JsonObject { ["offer_id"] = Kit.Q30, ["term_months"] = 6 });
        var sid = (await k.Call(run, Tools.CreateInstallment, new JsonObject { ["term_months"] = 6 })).Result!["session_id"]!.GetValue<string>();
        Assert.Empty(k.Ct.DataShares(run));
        k.Installments.Advance(sid, 5);
        await k.Ct.RecordInstallmentStatusAsync(sid, 5, ObservationSource.Poll);
        Assert.Equal("installment signed by the user and confirmed", Assert.Single(k.Ct.DataShares(run)).Trigger);
    }

    // ---------------------------------------------------------------- live stock (R24)

    [Fact] public async Task An_item_that_sold_out_after_the_choice_is_not_paid_for()
    {
        var (k, run) = await Chosen();
        k.Ct.SetSimStock(Kit.Q30, 0);
        var pay = await k.Call(run, Tools.CreatePayment, new JsonObject { ["idempotency_key"] = "k1" });
        var v = Assert.Single(pay.Violations);
        Assert.Equal("R24", v.RuleId);
        Assert.Empty(k.Ct.GetRun(run).PaymentViews);
        var inst = await k.Call(run, Tools.CreateInstallment, new JsonObject { ["term_months"] = 6 });
        Assert.Contains(inst.Violations, x => x.RuleId == "R24");
        Assert.Contains(k.Ct.GetFault(run).Events, e => e.Party == FaultParty.Merchant && e.Verdict.Contains("sold out"));
        Assert.Empty(k.Store.Breakers());                                                    // a change in the world, not the agent's mistake

        var again = await k.Call(run, Tools.SearchOffers, new JsonObject());
        Assert.DoesNotContain(again.Result!["eligible"]!.AsArray(), o => o!["offer_id"]!.GetValue<string>() == Kit.Q30);
    }

    // ---------------------------------------------------------------- status 5 gate: signed total (R20)

    [Fact] public async Task Status_5_cancels_when_the_application_total_differs_from_the_signed_checkout()
    {
        var (k, run) = await Chosen(methods: [PaymentMethod.Installment]);
        await k.Call(run, Tools.QuoteInstallment, new JsonObject { ["offer_id"] = Kit.Q30, ["term_months"] = 6 });
        var sid = (await k.Call(run, Tools.CreateInstallment, new JsonObject { ["term_months"] = 6 })).Result!["session_id"]!.GetValue<string>();
        // Simulates a total that drifted from what the merchant signed (e.g. a merchant-side edit of the order).
        var r = k.Ct.RequireRun(run);
        r.Checkout = r.Checkout! with { Total = 159m };
        k.Store.SaveRun(r);
        k.Installments.Advance(sid, 5);
        await k.Ct.RecordInstallmentStatusAsync(sid, 5, ObservationSource.Poll);

        Assert.Equal(7, await k.Installments.GetStatusAsync(sid, "", default));
        var inc = Assert.Single(k.Incidents(run), i => i.RuleId == "R20");
        Assert.Equal("159.00 GEL as signed at choice", inc.Expected);
        Assert.Contains(k.Ct.GetRun(run).Messages, m => m.Text.Contains("matched the order the shop signed"));
        Assert.Contains(k.Ct.GetFault(run).Events, e => e.Party == FaultParty.Merchant);
        Assert.Empty(k.Ct.DataShares(run));
    }

    // ---------------------------------------------------------------- Flitt callbacks: amount + currency

    [Theory]
    [InlineData(null, "GEL", "no amount")]
    [InlineData(1.79, "GEL", "amount 1.79 differs")]
    [InlineData(179.0, "USD", "currency USD differs")]
    public async Task A_signed_callback_for_another_amount_or_currency_is_rejected(double? amount, string currency, string reason)
    {
        var (k, run) = await Chosen();
        k.Payments.PlanOutcome(k.Ct.RequireRun(run).OrderId, PaymentStatus.Processing);
        await k.Call(run, Tools.CreatePayment, new JsonObject { ["idempotency_key"] = "k1" });
        var order = k.Ct.GetRun(run).Context.Payments.Single().OrderId;

        var e = await Assert.ThrowsAsync<ControlTowerException>(() =>
            k.Ct.RecordPaymentStatusAsync(order, PaymentStatus.Approved, ObservationSource.SignedCallback, null, amount: (decimal?)amount, currency: currency));
        Assert.Equal(409, e.Status);
        Assert.Contains(reason, e.Message);
        Assert.Contains(k.Store.ListAudit(run, 100), a => a.Kind == "callback_rejected");
        Assert.NotEqual(PaymentStatus.Approved, k.Ct.GetRun(run).PaymentViews.Single().Status);

        await k.Ct.RecordPaymentStatusAsync(order, PaymentStatus.Approved, ObservationSource.SignedCallback, null, amount: 179m, currency: "GEL");
        Assert.Equal(PaymentStatus.Approved, k.Ct.GetRun(run).PaymentViews.Single().Status);
    }
}
