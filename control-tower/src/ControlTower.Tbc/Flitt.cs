using System.Globalization;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using ControlTower.Core.Domain;
using ControlTower.Core.Gateways;

namespace ControlTower.Tbc;

public sealed class FlittOptions
{
    public string BaseUrl { get; set; } = "https://pay.flitt.com";
    public string MerchantId { get; set; } = "";
    public string SecretKey { get; set; } = "";
}

/// <summary>
/// Flitt (TBC Group) request/response signature: lowercase hex SHA-1 of
/// "secret|v1|v2|..." where v1..vn are the NON-EMPTY parameters sorted by name, excluding
/// "signature" and "response_signature_string". See https://docs.flitt.com/api/building-signature/.
/// </summary>
public static class FlittSignature
{
    private static readonly HashSet<string> Excluded = ["signature", "response_signature_string"];

    public static string Compute(string secret, IEnumerable<KeyValuePair<string, string?>> parameters)
    {
        var values = parameters
            .Where(kv => !Excluded.Contains(kv.Key) && !string.IsNullOrEmpty(kv.Value))
            .OrderBy(kv => kv.Key, StringComparer.Ordinal)
            .Select(kv => kv.Value!);
        var s = string.Join("|", new[] { secret }.Concat(values));
        return Convert.ToHexStringLower(SHA1.HashData(Encoding.UTF8.GetBytes(s)));
    }

    public static string Compute(string secret, JsonObject parameters) => Compute(secret, Flatten(parameters));

    /// <summary>Checks a callback or response body (the object inside "response", or the flat callback object).</summary>
    public static bool Verify(string secret, JsonObject parameters)
    {
        var given = parameters["signature"]?.ToString();
        if (string.IsNullOrEmpty(given)) return false;
        var expected = Compute(secret, parameters);
        return CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(expected), Encoding.ASCII.GetBytes(given.ToLowerInvariant()));
    }

    /// <summary>JSON scalars as Flitt prints them: strings unquoted, numbers as written, null as empty.</summary>
    public static IEnumerable<KeyValuePair<string, string?>> Flatten(JsonObject o) =>
        o.Select(kv => new KeyValuePair<string, string?>(kv.Key, kv.Value switch
        {
            null => null,
            JsonValue v when v.TryGetValue<string>(out var s) => s,
            JsonValue v => v.ToJsonString(),
            _ => kv.Value.ToJsonString(),
        }));

    public static string Tetri(decimal gel) => ((long)Math.Round(gel * 100m, MidpointRounding.AwayFromZero)).ToString(CultureInfo.InvariantCulture);

    public static PaymentStatus MapStatus(string? orderStatus) => orderStatus switch
    {
        "approved" => PaymentStatus.Approved,
        "declined" => PaymentStatus.Declined,
        "expired" => PaymentStatus.Expired,
        "reversed" => PaymentStatus.Reversed,
        "processing" => PaymentStatus.Processing,
        _ => PaymentStatus.Created,
    };
}

/// <summary>Flitt host-to-host client (test mode: merchant 1549901, secret "test").</summary>
public sealed class FlittClient(HttpClient http, FlittOptions options) : IPaymentGateway
{
    public string Name => "flitt";

    public async Task<GatewayPayment> ChargeSavedCardAsync(ChargeRequest r, CancellationToken ct)
    {
        var req = new JsonObject
        {
            ["order_id"] = r.OrderId,
            ["order_desc"] = r.Description,
            ["currency"] = r.Currency,
            ["amount"] = FlittSignature.Tetri(r.Amount),
            ["rectoken"] = r.CardToken,
            ["merchant_id"] = options.MerchantId,
        };
        var resp = await PostAsync("/api/recurring/", req, ct);
        return ToPayment(resp, r.OrderId);
    }

    public async Task<GatewayPayment> GetStatusAsync(string orderId, CancellationToken ct)
    {
        var req = new JsonObject { ["order_id"] = orderId, ["merchant_id"] = options.MerchantId, ["version"] = "1.0.1" };
        return ToPayment(await PostAsync("/api/status/order_id", req, ct), orderId);
    }

    public async Task<GatewayRefund> RefundAsync(string orderId, decimal amount, string currency, string refundId, CancellationToken ct)
    {
        var r = await ReverseAsync(orderId, amount, currency, refundId, ct);
        var status = FlittSignature.MapStatus(r["reverse_status"]?.ToString() == "approved" ? "reversed" : r["order_status"]?.ToString());
        return new GatewayRefund(refundId, orderId, amount, status, false, r["response_description"]?.ToString());
    }

    /// <summary>Full or partial refund. reverse_id makes retries safe.</summary>
    public async Task<JsonObject> ReverseAsync(string orderId, decimal amount, string currency, string reverseId, CancellationToken ct)
    {
        var req = new JsonObject
        {
            ["order_id"] = orderId, ["currency"] = currency, ["amount"] = FlittSignature.Tetri(amount),
            ["merchant_id"] = options.MerchantId, ["reverse_id"] = reverseId,
        };
        return await PostAsync("/api/reverse/order_id", req, ct);
    }

    private async Task<JsonObject> PostAsync(string path, JsonObject request, CancellationToken ct)
    {
        request["signature"] = FlittSignature.Compute(options.SecretKey, request);
        HttpResponseMessage res;
        try
        {
            res = await http.PostAsJsonAsync(options.BaseUrl.TrimEnd('/') + path, new JsonObject { ["request"] = request }, ct);
        }
        catch (HttpRequestException e) { throw new GatewayException("Flitt unreachable: " + e.Message, e); }
        var body = await res.Content.ReadFromJsonAsync<JsonObject>(ct) ?? throw new GatewayException("Empty Flitt response");
        var response = body["response"] as JsonObject ?? throw new GatewayException("Flitt response without 'response'");
        if (response["response_status"]?.ToString() == "failure")
            throw new GatewayException($"Flitt error {response["error_code"]}: {response["error_message"]}");
        if (!FlittSignature.Verify(options.SecretKey, response))
            throw new GatewayException("Flitt response signature is not valid");
        return response;
    }

    private static GatewayPayment ToPayment(JsonObject r, string orderId)
    {
        var status = r["order_status"]?.ToString();
        var amount = decimal.TryParse(r["amount"]?.ToString(), NumberStyles.Number, CultureInfo.InvariantCulture, out var tetri) ? tetri / 100m : 0m;
        return new GatewayPayment(r["payment_id"]?.ToString() ?? orderId, orderId, FlittSignature.MapStatus(status), amount,
            r["currency"]?.ToString() ?? "GEL", status ?? "", r["response_description"]?.ToString());
    }
}
