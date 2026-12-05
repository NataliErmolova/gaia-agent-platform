using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json.Nodes;
using ControlTower.Core.Domain;
using ControlTower.Core.Gateways;

namespace ControlTower.Tbc;

public sealed class TbcInstallmentsOptions
{
    public string BaseUrl { get; set; } = "https://test-api.tbcbank.ge";
    public string ApiKey { get; set; } = "";
    public string ApiSecret { get; set; } = "";
    public string Scope { get; set; } = "online_installments";
}

public sealed record StatusChange(string SessionId, int Status);

/// <summary>
/// TBC Online Installments client (developers.tbcbank.ge). Verified against the sandbox on 5 Dec 2026: token 200,
/// create 201. TBC sends no callbacks, so statuses are polled (per application, or via the status-changes feed).
/// </summary>
public sealed class TbcInstallmentsClient(HttpClient http, TbcInstallmentsOptions options, TimeProvider time) : IInstallmentGateway
{
    private const string Base = "/v1/online-installments";
    private readonly SemaphoreSlim _tokenLock = new(1, 1);
    private string? _token;
    private DateTimeOffset _tokenExpires;

    public string Name => "tbc-sandbox";

    private async Task<string> TokenAsync(CancellationToken ct)
    {
        await _tokenLock.WaitAsync(ct);
        try
        {
            if (_token is not null && time.GetUtcNow() < _tokenExpires) return _token;
            using var req = new HttpRequestMessage(HttpMethod.Post, Url("/oauth/token"));
            req.Headers.Authorization = new AuthenticationHeaderValue("Basic", Convert.ToBase64String(Encoding.UTF8.GetBytes($"{options.ApiKey}:{options.ApiSecret}")));
            req.Content = new FormUrlEncodedContent(new Dictionary<string, string> { ["grant_type"] = "client_credentials", ["scope"] = options.Scope });
            var body = await SendAsync(req, ct);
            _token = body?["access_token"]?.ToString() ?? throw new GatewayException("TBC token response without access_token");
            var seconds = int.TryParse(body["expires_in"]?.ToString(), out var s) ? s : 3600;
            _tokenExpires = time.GetUtcNow().AddSeconds(Math.Max(60, seconds - 60));
            return _token;
        }
        finally { _tokenLock.Release(); }
    }

    public async Task<GatewayApplication> CreateAsync(InstallmentRequest r, CancellationToken ct)
    {
        var sum = r.Products.Sum(p => p.Price * p.Quantity);
        if (sum != r.PriceTotal) throw new GatewayException($"priceTotal {r.PriceTotal} must equal the sum of products {sum} exactly (TBC returns 400 otherwise)");
        var payload = new JsonObject
        {
            ["merchantKey"] = r.MerchantKey,
            ["priceTotal"] = r.PriceTotal,
            ["campaignId"] = r.CampaignId,
            ["invoiceId"] = r.OrderId,
            ["products"] = new JsonArray(r.Products.Select(p => (JsonNode)new JsonObject { ["name"] = p.Name, ["price"] = p.Price, ["quantity"] = p.Quantity }).ToArray()),
        };
        using var req = await AuthorizedAsync(HttpMethod.Post, Base + "/applications", payload, ct);
        using var res = await RawSendAsync(req, ct);
        var body = await ReadAsync(res, ct);
        var sessionId = body?["sessionId"]?.ToString() ?? throw new GatewayException("TBC create response without sessionId");
        return new GatewayApplication(sessionId, res.Headers.Location?.ToString());
    }

    public async Task<int> GetStatusAsync(string sessionId, string merchantKey, CancellationToken ct)
    {
        // TBC's status endpoint is a GET WITH a JSON body ({merchantKey}). HttpClient allows that.
        using var req = await AuthorizedAsync(HttpMethod.Get, $"{Base}/applications/{sessionId}/status", new JsonObject { ["merchantKey"] = merchantKey }, ct);
        var body = await SendAsync(req, ct);
        return ReadStatus(body) ?? throw new GatewayException("TBC status response without a status code");
    }

    /// <summary>
    /// Approved term / monthly / total, if TBC's status response carries them. The public docs don't name these fields, so
    /// they are read defensively; when none is present this returns null and the Control Tower records "terms not
    /// reported" (it still checks the total it sent).
    /// </summary>
    public async Task<ApprovedTerms?> GetApprovedTermsAsync(string sessionId, string merchantKey, CancellationToken ct)
    {
        using var req = await AuthorizedAsync(HttpMethod.Get, $"{Base}/applications/{sessionId}/status", new JsonObject { ["merchantKey"] = merchantKey }, ct);
        var body = await SendAsync(req, ct) as JsonObject;
        static decimal? D(JsonObject? o, params string[] keys)
        {
            foreach (var k in keys)
                if (o?[k] is JsonValue v && decimal.TryParse(v.ToString(), System.Globalization.NumberStyles.Number, System.Globalization.CultureInfo.InvariantCulture, out var d)) return d;
            return null;
        }
        var term = D(body, "term", "termMonths", "duration", "loanTerm", "approvedTerm");
        if (term is null) return null;
        return new ApprovedTerms((int)term.Value, D(body, "monthlyPayment", "monthly", "monthlyAmount"), D(body, "loanAmount", "priceTotal", "amount"));
    }

    public async Task ConfirmAsync(string sessionId, string merchantKey, CancellationToken ct)
    {
        using var req = await AuthorizedAsync(HttpMethod.Post, $"{Base}/applications/{sessionId}/confirm", new JsonObject { ["merchantKey"] = merchantKey }, ct);
        await SendAsync(req, ct);
    }

    public async Task CancelAsync(string sessionId, string merchantKey, CancellationToken ct)
    {
        using var req = await AuthorizedAsync(HttpMethod.Post, $"{Base}/applications/{sessionId}/cancel", new JsonObject { ["merchantKey"] = merchantKey }, ct);
        await SendAsync(req, ct);
    }

    /// <summary>Reads the merchant's status-changes feed, then acknowledges it (sync) so the same changes aren't returned again.</summary>
    public async Task<List<StatusChange>> PullStatusChangesAsync(string merchantKey, int take, CancellationToken ct)
    {
        using var req = await AuthorizedAsync(HttpMethod.Get, $"{Base}/merchant/applications/status-changes", new JsonObject { ["merchantKey"] = merchantKey, ["take"] = take }, ct);
        var body = await SendAsync(req, ct);
        var changes = new List<StatusChange>();
        Collect(body, changes);
        var syncId = Find(body, "synchronizationRequestId");
        if (syncId is not null)
        {
            using var ack = await AuthorizedAsync(HttpMethod.Post, $"{Base}/merchant/applications/status-changes-sync",
                new JsonObject { ["merchantKey"] = merchantKey, ["synchronizationRequestId"] = syncId }, ct);
            await SendAsync(ack, ct);
        }
        return changes;
    }

    // The exact field names of the feed are not in TBC's public nav; parse defensively.
    private static void Collect(JsonNode? n, List<StatusChange> into)
    {
        switch (n)
        {
            case JsonObject o:
                var sid = o["sessionId"]?.ToString();
                var st = ReadStatus(o);
                if (sid is not null && st is not null) into.Add(new StatusChange(sid, st.Value));
                foreach (var kv in o) if (kv.Value is JsonObject or JsonArray) Collect(kv.Value, into);
                break;
            case JsonArray a:
                foreach (var x in a) Collect(x, into);
                break;
        }
    }

    private static string? Find(JsonNode? n, string key) => n switch
    {
        JsonObject o when o[key] is { } v => v.ToString(),
        JsonObject o => o.Select(kv => Find(kv.Value, key)).FirstOrDefault(x => x is not null),
        JsonArray a => a.Select(x => Find(x, key)).FirstOrDefault(x => x is not null),
        _ => null,
    };

    private static int? ReadStatus(JsonNode? body)
    {
        foreach (var k in new[] { "statusId", "status", "applicationStatus", "statusCode" })
            if (body?[k] is JsonValue v && int.TryParse(v.ToString(), out var i)) return i;
        return null;
    }

    private string Url(string path) => options.BaseUrl.TrimEnd('/') + path;

    private async Task<HttpRequestMessage> AuthorizedAsync(HttpMethod method, string path, JsonObject body, CancellationToken ct)
    {
        var req = new HttpRequestMessage(method, Url(path)) { Content = JsonContent.Create(body) };
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", await TokenAsync(ct));
        return req;
    }

    private async Task<HttpResponseMessage> RawSendAsync(HttpRequestMessage req, CancellationToken ct)
    {
        try { return await http.SendAsync(req, ct); }
        catch (HttpRequestException e) { throw new GatewayException("TBC unreachable: " + e.Message, e); }
    }

    private async Task<JsonObject?> SendAsync(HttpRequestMessage req, CancellationToken ct)
    {
        using var res = await RawSendAsync(req, ct);
        return await ReadAsync(res, ct);
    }

    private static async Task<JsonObject?> ReadAsync(HttpResponseMessage res, CancellationToken ct)
    {
        var text = await res.Content.ReadAsStringAsync(ct);
        if (!res.IsSuccessStatusCode) throw new GatewayException($"TBC returned {(int)res.StatusCode}: {Truncate(text)}");
        if (string.IsNullOrWhiteSpace(text) || res.StatusCode == HttpStatusCode.NoContent) return null;
        return JsonNode.Parse(text) as JsonObject;
    }

    private static string Truncate(string s) => s.Length > 300 ? s[..300] + "…" : s;
}
