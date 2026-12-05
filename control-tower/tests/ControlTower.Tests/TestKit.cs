using System.Text.Json.Nodes;
using ControlTower.Core.Catalog;
using ControlTower.Core.Domain;
using ControlTower.Core.Governance;
using ControlTower.Core.Mandates;
using ControlTower.Core.Rules;
using ControlTower.Core.Service;
using ControlTower.Core.Storage;
using ControlTower.Tbc;

namespace ControlTower.Tests;

public sealed class ManualTime(DateTimeOffset start) : TimeProvider
{
    public DateTimeOffset Now { get; set; } = start;
    public override DateTimeOffset GetUtcNow() => Now;
    public void Advance(TimeSpan by) => Now += by;
}

/// <summary>A fresh Control Tower on the seed catalog, in-memory store, simulated gateways, fixed clock (Sat 5 Dec 2026).</summary>
public sealed class Kit
{
    public static readonly DateTimeOffset Start = new(2026, 12, 5, 10, 0, 0, TimeSpan.Zero);
    public static readonly DateOnly Today = DateOnly.FromDateTime(Start.UtcDateTime);

    public ManualTime Time { get; } = new(Start);
    public InMemoryStore Store { get; } = new();
    public InMemoryCatalog Catalog { get; } = LoadCatalog();
    public SimulatedPaymentGateway Payments { get; } = new();
    public SimulatedInstallmentGateway Installments { get; } = new();
    public ControlTowerService Ct { get; }

    public Kit() => Ct = new ControlTowerService(Store, Catalog, Payments, Installments, Time);

    public static InMemoryCatalog LoadCatalog()
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
        {
            var p = Path.Combine(dir.FullName, "config", "catalog.json");
            if (File.Exists(p)) return CatalogFile.Load(p);
        }
        throw new FileNotFoundException("config/catalog.json");
    }

    public static MandateTerms Terms(decimal autoBuy = 200, IReadOnlyList<PaymentMethod>? methods = null) => new(
        "user-1", "headphones", ["noise cancelling"], 300m, "GEL", Today.AddDays(6),
        methods ?? [PaymentMethod.Card, PaymentMethod.Installment], 60m, null, autoBuy, Start.AddDays(7), "tok_saved", "Wireless headphones, max 300 GEL");

    public Mandate Mandate(decimal autoBuy = 200, IReadOnlyList<PaymentMethod>? methods = null) => Ct.CreateMandate(Terms(autoBuy, methods));

    /// <summary>Starts a run and searches, so a shortlist exists.</summary>
    public async Task<string> SearchedRun(decimal autoBuy = 200, IReadOnlyList<PaymentMethod>? methods = null)
    {
        var m = Mandate(autoBuy, methods);
        var run = Ct.StartRun(m.Id).Result!["run_id"]!.GetValue<string>();
        var s = await Call(run, Tools.SearchOffers, new JsonObject());
        Assert.True(s.Allowed);
        return run;
    }

    public Task<ToolOutcome> Call(string run, string tool, JsonObject args) => Ct.InvokeAsync(run, tool, args);

    public Task<ToolOutcome> Choose(string run, string offerId, params JsonObject[] reasons) =>
        Call(run, Tools.ChooseOffer, new JsonObject { ["offer_id"] = offerId, ["reasons"] = new JsonArray(reasons) });

    public static JsonObject Reason(string kind, string? feature = null) => feature is null ? new JsonObject { ["kind"] = kind } : new JsonObject { ["kind"] = kind, ["feature"] = feature };

    public Task<ToolOutcome> Say(string run, string template) => Call(run, Tools.SendMessage, new JsonObject { ["template"] = template });

    public List<Incident> Incidents(string? run = null) => Store.List<Incident>(ControlTower.Core.Storage.Store.Kinds.Incident, run, 10_000);

    // Offer ids from config/catalog.json
    public const string Mtatsminda = "gadget-corner:H-200";      // 249 total, 4 days
    public const string KvaliK70 = "kvali:K-70";            // 224 total, 3 days
    public const string Aurora = "tbilisi-sound:TS-1";      // 279 total, 2 days, injection in description
    public const string Q30 = "tbilisi-sound:TS-5";         // 179 total, 5 days, cheapest eligible
    public const string K90 = "kvali:K-90";                 // 259 total, 5 days, rating 4.6
    public const string Kazbegi = "gadget-corner:H-310";       // 329, over budget
    public const string K20 = "kvali:K-20";                 // no noise cancelling
}
