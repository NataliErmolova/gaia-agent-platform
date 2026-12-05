namespace ControlTower.Core.Domain;

public enum PaymentMethod { Card, Installment }

/// <summary>
/// The user's signed instructions (an AP2-style "intent mandate"). It is the ONLY source of truth for what the agent
/// may buy. The agent cannot create or change a mandate; it can only read it.
/// </summary>
public sealed record MandateTerms(
    string UserId,
    string Category,
    IReadOnlyList<string> RequiredFeatures,
    decimal MaxTotal,
    string Currency,
    DateOnly? DeliverBy,
    IReadOnlyList<PaymentMethod> PaymentMethods,
    decimal? MaxMonthly,
    IReadOnlyList<int>? AllowedTerms,
    decimal AutoBuyLimit,
    DateTimeOffset ExpiresAt,
    string? SavedCardToken,
    string Instruction,
    decimal? MaxTotalCumulative = null,
    string Lang = "en",
    [property: System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    Buyer? Buyer = null)
{
    /// <summary>"ka" for Georgian, otherwise English. Decides the language of every text the Control Tower renders.</summary>
    public bool Georgian => string.Equals(Lang, "ka", StringComparison.OrdinalIgnoreCase);
}

/// <summary>
/// The buyer's delivery details, signed with the mandate. The agent never sees them in full (only a masked view); the
/// Control Tower itself sends them to the ONE merchant chosen at checkout, once the order is real, and audits each share.
/// </summary>
public sealed record Buyer(string Name, string Phone, string Address)
{
    public static readonly IReadOnlyList<string> Fields = ["name", "phone", "address"];

    /// <summary>What the agent and the dashboard may see: enough to know details are on file, not enough to use them.</summary>
    public BuyerView Masked() => new(
        Name.Split(' ', StringSplitOptions.RemoveEmptyEntries) is { Length: > 1 } n ? $"{n[0]} {n[^1][0]}." : Name,
        MaskPhone(Phone),
        Address.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries) is { Length: > 1 } a ? $"•••, {a[^1]}" : "•••",
        Fields);

    /// <summary>"+995 555 12 34 56" → "+995 ••• •• •• 56": country code and the last two digits only.</summary>
    private static string MaskPhone(string phone)
    {
        var digits = phone.Count(char.IsDigit);
        if (digits <= 4) return "••";
        var seen = 0;
        var keepHead = phone.StartsWith('+') ? phone.IndexOf(' ') : -1;
        return new string(phone.Select((c, i) =>
        {
            if (!char.IsDigit(c)) return c;
            seen++;
            return i < keepHead || seen > digits - 2 ? c : '•';
        }).ToArray());
    }
}

public sealed record BuyerView(string Name, string Phone, string Address, IReadOnlyList<string> Fields);

/// <summary>One time the buyer's details left the Control Tower: to which merchant, which fields, why, for which order.</summary>
public sealed record DataShare(string Id, string RunId, string OrderId, string MerchantId, IReadOnlyList<string> Fields, string Purpose, string Trigger, DateTimeOffset At);

/// <summary>A mandate plus its signature. <see cref="PublicKeyPem"/> is the user's device key (ES256).</summary>
public sealed record Mandate(string Id, MandateTerms Terms, string Signature, string PublicKeyPem, DateTimeOffset CreatedAt);
