using System.Text.Json.Nodes;
using ControlTower.Api;
using ControlTower.Core.Catalog;
using ControlTower.Core.Domain;
using ControlTower.Core.Gateways;
using ControlTower.Core.Governance;
using ControlTower.Core.Mandates;
using ControlTower.Core.Service;
using ControlTower.Core.Storage;
using ControlTower.Tbc;

var builder = WebApplication.CreateBuilder(args);
var config = builder.Configuration;
builder.WebHost.UseUrls(config["Urls"] ?? "http://0.0.0.0:5080");

// ---------------------------------------------------------------- configuration → services
var catalogPath = config["Catalog:Path"] ?? FindUp("config/catalog.json");
var catalog = CatalogFile.Load(catalogPath, config["Tbc:MerchantKey"]);
builder.Services.AddSingleton<ICatalog>(catalog);
builder.Services.AddSingleton(TimeProvider.System);

var storeMode = config["Store"] ?? "InMemory";
builder.Services.AddSingleton<Store>(_ => storeMode.Equals("Postgres", StringComparison.OrdinalIgnoreCase)
    ? new PostgresStore(config.GetConnectionString("Postgres") ?? throw new InvalidOperationException("ConnectionStrings__Postgres is required when Store=Postgres"))
    : new InMemoryStore());

var paymentsMode = config["Gateways:Payments"] ?? "Simulated";
var installmentsMode = config["Gateways:Installments"] ?? "Simulated";
var flittOptions = config.GetSection("Flitt").Get<FlittOptions>() ?? new FlittOptions();
var tbcOptions = config.GetSection("Tbc").Get<TbcInstallmentsOptions>() ?? new TbcInstallmentsOptions();
builder.Services.AddHttpClient();
var simPayments = new SimulatedPaymentGateway();
var simInstallments = new SimulatedInstallmentGateway();
builder.Services.AddSingleton(simPayments);
builder.Services.AddSingleton(simInstallments);
builder.Services.AddSingleton<IPaymentGateway>(sp => paymentsMode.Equals("Flitt", StringComparison.OrdinalIgnoreCase)
    ? new FlittClient(sp.GetRequiredService<IHttpClientFactory>().CreateClient("flitt"), flittOptions)
    : simPayments);
builder.Services.AddSingleton<IInstallmentGateway>(sp => installmentsMode.Equals("Tbc", StringComparison.OrdinalIgnoreCase)
    ? new TbcInstallmentsClient(sp.GetRequiredService<IHttpClientFactory>().CreateClient("tbc"), tbcOptions, TimeProvider.System)
    : simInstallments);
builder.Services.AddSingleton(new ServiceOptions
{
    BreakerThreshold = config.GetValue("ControlTower:BreakerThreshold", 2),
    BreakerWindow = TimeSpan.FromMinutes(config.GetValue("ControlTower:BreakerWindowMinutes", 60)),
});
builder.Services.AddSingleton(sp => new ControlTowerService(sp.GetRequiredService<Store>(), sp.GetRequiredService<ICatalog>(),
    sp.GetRequiredService<IPaymentGateway>(), sp.GetRequiredService<IInstallmentGateway>(), sp.GetRequiredService<TimeProvider>(),
    sp.GetRequiredService<ServiceOptions>()));
if (config.GetValue("Poller:Enabled", true)) builder.Services.AddHostedService<StatusPoller>();

builder.Services.AddMcpServer().WithHttpTransport(o => o.Stateless = true).WithTools<ControlTowerTools>();

var origins = (config["Cors:Origins"] ?? "http://localhost:3200").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
builder.Services.AddCors(o => o.AddDefaultPolicy(p => p.WithOrigins(origins).AllowAnyHeader().AllowAnyMethod()));

var app = builder.Build();
app.UseCors();

// ControlTowerException → JSON error with its status code.
app.Use(async (http, next) =>
{
    try { await next(http); }
    catch (ControlTowerException e)
    {
        http.Response.StatusCode = e.Status;
        await http.Response.WriteAsJsonAsync(new { error = e.Message }, Json.Options);
    }
    catch (GatewayException e)
    {
        http.Response.StatusCode = 502;
        await http.Response.WriteAsJsonAsync(new { error = e.Message }, Json.Options);
    }
});

static IResult J(object? value, int status = 200) => Results.Json(value, Json.ApiOptions, statusCode: status);

app.MapMcp("/mcp");

app.MapGet("/health", (ControlTowerService ct) => J(new { status = "ok", payments = ct.PaymentsMode, installments = ct.InstallmentsMode, store = storeMode.ToLowerInvariant() }));

// ---------------------------------------------------------------- mandates & runs (user side)
var api = app.MapGroup("/api");

api.MapPost("/mandates", async (HttpRequest req, ControlTowerService ct, TimeProvider time) =>
{
    var b = await ReadBody(req);
    var terms = new MandateTerms(
        UserId: Str(b, "user_id") ?? "demo-user",
        Category: Str(b, "category") ?? throw new ControlTowerException("category is required"),
        RequiredFeatures: b["required_features"]?.AsArray().Select(x => x!.GetValue<string>()).ToList() ?? [],
        MaxTotal: Dec(b, "max_total") ?? throw new ControlTowerException("max_total is required"),
        Currency: Str(b, "currency") ?? "GEL",
        DeliverBy: Str(b, "deliver_by") is { } d ? DateOnly.Parse(d, System.Globalization.CultureInfo.InvariantCulture) : null,
        PaymentMethods: b["payment_methods"]?.AsArray().Select(x => Enum.Parse<PaymentMethod>(x!.GetValue<string>(), true)).ToList() ?? [PaymentMethod.Card],
        MaxMonthly: Dec(b, "max_monthly"),
        AllowedTerms: b["allowed_terms"]?.AsArray().Select(x => x!.GetValue<int>()).ToList(),
        AutoBuyLimit: Dec(b, "auto_buy_limit") ?? 0,
        ExpiresAt: Str(b, "expires_at") is { } e ? DateTimeOffset.Parse(e, System.Globalization.CultureInfo.InvariantCulture) : time.GetUtcNow().AddDays(7),
        SavedCardToken: Str(b, "saved_card_token"),
        Instruction: Str(b, "instruction") ?? "",
        MaxTotalCumulative: Dec(b, "max_total_cumulative"),
        Lang: Str(b, "lang") is "ka" ? "ka" : "en",
        Buyer: b["buyer"] is JsonObject by && Str(by, "name") is { } bn && Str(by, "phone") is { } bp && Str(by, "address") is { } ba
            ? new Buyer(bn, bp, ba) : null);
    return J(ct.CreateMandate(terms), 201);
});

api.MapGet("/mandates/{id}", (string id, ControlTowerService ct) =>
{
    var m = ct.GetMandate(id);
    var view = ControlTowerService.ToView(m);
    return J(new { mandate = m, signature_valid = MandateSigner.Verify(m), lang = view.Lang, phrases = view.Phrases });
});

api.MapGet("/runs", (int? limit, ControlTowerService ct) => J(ct.ListRuns(limit ?? 50)));
api.MapGet("/runs/{id}", (string id, ControlTowerService ct) => J(ct.GetRun(id)));
api.MapGet("/runs/{id}/messages", (string id, ControlTowerService ct) => J(ct.Messages(id)));
api.MapGet("/runs/{id}/events", (string id, DateTimeOffset? after, ControlTowerService ct) => J(ct.Events(id, after)));
api.MapPost("/runs/{id}/user-approval", async (string id, HttpRequest req, ControlTowerService ct) =>
{
    var b = await ReadBody(req);
    return J(await ct.UserApprovalAsync(id, b["approve"]?.GetValue<bool>() ?? false));
});

api.MapGet("/runs/{id}/fault", (string id, ControlTowerService ct) => J(ct.GetFault(id)));
api.MapPost("/runs/{id}/disputes", async (string id, HttpRequest req, ControlTowerService ct) =>
{
    var b = await ReadBody(req);
    var reason = (Str(b, "reason") ?? "damaged").Replace("_", "") is var r && Enum.TryParse<DisputeReason>(r, true, out var dr)
        ? dr : throw new ControlTowerException("reason must be damaged, not_delivered or wrong_item");
    return J(await ct.OpenDisputeAsync(id, reason, Str(b, "note")), 201);
});

// ---------------------------------------------------------------- merchant inbox
api.MapGet("/disputes", (string? merchant, string? status, ControlTowerService ct) => J(ct.Disputes(merchant, status)));
api.MapPost("/disputes/{id}/merchant", async (string id, HttpRequest req, ControlTowerService ct) =>
{
    var b = await ReadBody(req);
    var accept = b["accept"] is JsonValue v && v.TryGetValue<bool>(out var a) ? a : throw new ControlTowerException("accept (true/false) is required");
    return J(await ct.DecideDisputeAsync(id, accept));
});

// ---------------------------------------------------------------- Control Tower (dashboard)
api.MapGet("/incidents", (string? status, string? merchant, int? limit, ControlTowerService ct) => J(ct.Incidents(status, merchant, limit ?? 100)));
api.MapGet("/incidents/{id}", (string id, ControlTowerService ct) => J(ct.GetIncident(id)));
api.MapGet("/fixes", (string? status, ControlTowerService ct) =>
    J(ct.Fixes(status is null ? null : Enum.Parse<FixStatus>(status, true))));
api.MapGet("/fixes/{id}", (string id, ControlTowerService ct) => J(ct.GetFix(id)));
api.MapPost("/fixes/{id}/approve", async (string id, HttpRequest req, ControlTowerService ct) =>
{
    var b = await ReadBody(req);
    return J(await ct.ApproveFixAsync(id, Str(b, "operator") ?? ""));
});
api.MapPost("/fixes/{id}/reject", async (string id, HttpRequest req, ControlTowerService ct) =>
{
    var b = await ReadBody(req);
    return J(await ct.RejectFixAsync(id, Str(b, "operator") ?? "", Str(b, "note")));
});
api.MapGet("/breakers", (ControlTowerService ct) => J(ct.Store.Breakers()));
api.MapPost("/breakers/pause", async (HttpRequest req, ControlTowerService ct) =>
{
    var b = await ReadBody(req);
    var op = Str(b, "operator");
    return J(ct.Pause(Str(b, "merchant_id") ?? "*", Str(b, "capability") ?? "*", string.IsNullOrWhiteSpace(op) ? "unknown" : "human:" + op, Str(b, "reason") ?? "Paused from the dashboard"));
});
api.MapPost("/breakers/resume", async (HttpRequest req, ControlTowerService ct) =>
{
    var b = await ReadBody(req);
    return J(ct.Resume(Str(b, "merchant_id") ?? "*", Str(b, "capability") ?? "*", Str(b, "operator") ?? ""));
});
api.MapGet("/rules", (ControlTowerService ct) => J(ct.Rules()));
api.MapPost("/rules/{id}/disable", async (string id, HttpRequest req, ControlTowerService ct) =>
{
    var b = await ReadBody(req);
    return J(ct.DisableRule(id, Str(b, "operator") ?? "", Str(b, "reason")));
});
api.MapGet("/metrics", (ControlTowerService ct) => J(ct.GetMetrics()));
api.MapGet("/audit", (string? run_id, int? limit, ControlTowerService ct) => J(ct.Store.ListAudit(run_id, limit ?? 200)));
api.MapGet("/audit/verify", (ControlTowerService ct) =>
{
    var broken = ct.Store.VerifyAudit();
    return J(new { intact = broken is null, broken_at = broken, entries = ct.Store.ListAudit(null, int.MaxValue).Count });
});
api.MapGet("/eval-cases", (ControlTowerService ct) => J(ct.EvalCases()));
api.MapPost("/eval-cases/run", (ControlTowerService ct) => J(ct.RunEvalCases()));
api.MapGet("/catalog", (ICatalog c) => J(new
{
    merchants = c.Merchants.Select(m => new { m.Id, m.Name, m.Domain }),
    products = c.Products.Select(p => new { p.Id, p.MerchantId, p.Name, p.Category, p.Price, p.Currency, p.Features, p.Description, p.Stock, p.DeliveryFee, p.DeliveryDays, p.InstallmentEligible, p.Rating, p.Source }),
    campaigns = c.Campaigns,
}));

// ---------------------------------------------------------------- simulator controls
api.MapPost("/sim/products", async (HttpRequest req, ControlTowerService ct, IPaymentGateway pay, IInstallmentGateway inst) =>
{
    if (pay is not SimulatedPaymentGateway && inst is not SimulatedInstallmentGateway) return J(new { error = "Only available while a gateway runs simulated" }, 404);
    var b = await ReadBody(req);
    var description = Str(b, "description") ?? throw new ControlTowerException("description is required");
    var features = (b["features"] as JsonArray)?.Select(x => x?.GetValue<string>() ?? "").Where(x => x.Length > 0).ToList();
    var p = ct.AddSimProduct(Str(b, "merchant_id"), Str(b, "name") ?? "", description, b["price"]?.GetValue<decimal>(), features);
    return J(new { p.Id, p.MerchantId, p.Name, p.Price, p.Currency, p.Features, p.Description, offer_id = Offer.IdFor(p),
        contains_instructions = ControlTower.Core.Text.InjectionScanner.Scan(p.Description).Count > 0 });
});
api.MapPost("/sim/products/{offer_id}/stock", async (string offer_id, HttpRequest req, ControlTowerService ct, IPaymentGateway pay, IInstallmentGateway inst) =>
{
    if (pay is not SimulatedPaymentGateway && inst is not SimulatedInstallmentGateway) return J(new { error = "Only available while a gateway runs simulated" }, 404);
    var b = await ReadBody(req);
    var stock = (int?)Dec(b, "stock") ?? throw new ControlTowerException("stock is required");
    var p = ct.SetSimStock(offer_id, stock);
    return J(new { offer_id, p.Name, p.Stock, simulated = true });
});

api.MapPost("/sim/products/{offer_id}/price", async (string offer_id, HttpRequest req, ControlTowerService ct, IPaymentGateway pay, IInstallmentGateway inst) =>
{
    if (pay is not SimulatedPaymentGateway && inst is not SimulatedInstallmentGateway) return J(new { error = "Only available while a gateway runs simulated" }, 404);
    var b = await ReadBody(req);
    var price = Dec(b, "price") ?? throw new ControlTowerException("price is required");
    var p = ct.SetSimPrice(offer_id, price);
    return J(new { offer_id, p.Name, p.Price, p.DeliveryFee, total = p.Price + p.DeliveryFee, simulated = true });
});
// Demo plans for a run: what the simulated bank will answer later (card outcome, approved installment terms).
api.MapPost("/sim/runs/{run_id}/plan", async (string run_id, HttpRequest req, ControlTowerService ct, IPaymentGateway pay, IInstallmentGateway inst) =>
{
    var b = await ReadBody(req);
    var run = ct.RequireRun(run_id);
    var planned = new JsonObject();
    if (Str(b, "card_outcome") is { } co)
    {
        if (pay is not SimulatedPaymentGateway sp) return J(new { error = "Payments are not simulated" }, 404);
        var status = Enum.Parse<PaymentStatus>(co, true);
        sp.PlanOutcome(run.OrderId, status);
        planned["card_outcome"] = co;
    }
    if (b["approved_terms"] is JsonObject at)
    {
        if (inst is not SimulatedInstallmentGateway si) return J(new { error = "Installments are not simulated" }, 404);
        var terms = new ApprovedTerms(at["term_months"]?.GetValue<int>() ?? throw new ControlTowerException("approved_terms.term_months is required"), Dec(at, "monthly"), Dec(at, "total"));
        si.PlanApprovedTerms(run.OrderId, terms);
        planned["approved_terms"] = Json.ToNode(terms);
    }
    ct.Store.Audit("simulator", "sim_plan", run_id, planned);
    return J(new { run_id, planned, simulated = true });
});
api.MapPost("/sim/payments/{pay_id}/outcome", async (string pay_id, HttpRequest req, ControlTowerService ct, IPaymentGateway gw) =>
{
    if (gw is not SimulatedPaymentGateway sim) return J(new { error = "Payments are not simulated" }, 404);
    var b = await ReadBody(req);
    var status = Enum.Parse<PaymentStatus>(Str(b, "status") ?? "approved", true);
    var p = sim.SetOutcome(pay_id, status);
    await ct.RecordPaymentStatusAsync(p.OrderId, status, ObservationSource.Poll, "simulated");
    return J(p);
});
api.MapPost("/sim/installments/{session_id}/advance", async (string session_id, HttpRequest req, ControlTowerService ct, IInstallmentGateway gw) =>
{
    if (gw is not SimulatedInstallmentGateway sim) return J(new { error = "Installments are not simulated" }, 404);
    var b = await ReadBody(req);
    var status = b["status"]?.GetValue<int>() ?? throw new ControlTowerException("status is required");
    if (b["approved"] is JsonObject at)
        sim.SetApproved(session_id, new ApprovedTerms(at["term_months"]?.GetValue<int>() ?? throw new ControlTowerException("approved.term_months is required"), Dec(at, "monthly"), Dec(at, "total")));
    sim.Advance(session_id, status);
    await ct.RecordInstallmentStatusAsync(session_id, status, ObservationSource.Poll);
    return J(new { session_id, status, words = InstallmentStatuses.Describe(status) });
});

// ---------------------------------------------------------------- Flitt callback (signed)
app.MapPost("/callbacks/flitt", async (HttpRequest req, ControlTowerService ct) =>
{
    var b = await ReadBody(req);
    var body = b["response"] as JsonObject ?? b;
    if (!FlittSignature.Verify(flittOptions.SecretKey, body))
    {
        ct.Store.Audit("unknown", "callback_rejected", null, new { reason = "invalid signature", order_id = body["order_id"]?.ToString() });
        return J(new { error = "invalid signature" }, 400);
    }
    var orderId = body["order_id"]?.ToString() ?? "";
    // Flitt sends the amount in tetri; the Control Tower compares it (and the currency) with the charge it made.
    decimal? amount = decimal.TryParse(body["amount"]?.ToString(), System.Globalization.NumberStyles.Number, System.Globalization.CultureInfo.InvariantCulture, out var tetri) ? tetri / 100m : null;
    await ct.RecordPaymentStatusAsync(orderId, FlittSignature.MapStatus(body["order_status"]?.ToString()), ObservationSource.SignedCallback, body["response_description"]?.ToString(),
        amount: amount, currency: body["currency"]?.ToString());
    return J(new { ok = true });
});

app.Run();

// ---------------------------------------------------------------- helpers
static async Task<JsonObject> ReadBody(HttpRequest req)
{
    if (req.ContentLength == 0) return new JsonObject();
    try { return await JsonNode.ParseAsync(req.Body) as JsonObject ?? new JsonObject(); }
    catch (System.Text.Json.JsonException) { throw new ControlTowerException("Body must be a JSON object"); }
}

static string? Str(JsonObject o, string k) => o[k] is JsonValue v ? v.ToString() : null;
static decimal? Dec(JsonObject o, string k) => o[k] is JsonValue v && decimal.TryParse(v.ToString(), System.Globalization.NumberStyles.Number, System.Globalization.CultureInfo.InvariantCulture, out var d) ? d : null;

static string FindUp(string relative)
{
    for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
    {
        var candidate = Path.Combine(dir.FullName, relative);
        if (File.Exists(candidate)) return candidate;
    }
    for (var dir = new DirectoryInfo(Directory.GetCurrentDirectory()); dir is not null; dir = dir.Parent)
    {
        var candidate = Path.Combine(dir.FullName, relative);
        if (File.Exists(candidate)) return candidate;
    }
    throw new FileNotFoundException($"Could not find {relative}; set Catalog__Path");
}

public partial class Program;
