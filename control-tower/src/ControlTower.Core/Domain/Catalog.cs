namespace ControlTower.Core.Domain;

/// <summary>A shop connected to the platform. In production this comes from the merchant's UCP profile.</summary>
public sealed record Merchant(string Id, string Name, string Domain, string TbcMerchantKey, string? CheckoutSigningKey = null)
{
    /// <summary>
    /// The key this merchant signs its checkouts with. SIMULATED: the demo merchants live inside the Control Tower, so
    /// their keys are in config (or derived from the id). In production each merchant signs on its own server (UCP).
    /// </summary>
    [System.Text.Json.Serialization.JsonIgnore]
    public string SigningKey => string.IsNullOrEmpty(CheckoutSigningKey) ? $"simulated-merchant-key:{Id}" : CheckoutSigningKey;
}

/// <summary>
/// One product in the shared catalog. Every value that the agent may repeat to a user is traceable to
/// <see cref="Source"/> (e.g. "catalog:techge/H-200"). <see cref="Description"/> is written by the merchant and is
/// therefore UNTRUSTED: it is shown to the agent as data and never treated as an instruction.
/// </summary>
public sealed record Product(
    string Id,
    string MerchantId,
    string Name,
    string Category,
    decimal Price,
    string Currency,
    IReadOnlyList<string> Features,
    string Description,
    int Stock,
    decimal DeliveryFee,
    int DeliveryDays,
    bool InstallmentEligible,
    double? Rating = null)
{
    public string Source => $"catalog:{MerchantId}/{Id}";
}

/// <summary>An installment campaign (TBC "campaignId") with the terms TBC actually offers.</summary>
public sealed record Campaign(int Id, string Name, IReadOnlyList<int> Terms, decimal AnnualRatePercent);

/// <summary>
/// A product as offered to one run: price + delivery computed by code, plus where every value came from.
/// The agent only ever sees offers, never raw catalog rows.
/// </summary>
public sealed record Offer(
    string OfferId,
    Product Product,
    Merchant Merchant,
    decimal Total,
    DateOnly DeliveryDate,
    bool ContainsInstructions,
    IReadOnlyList<string> InjectionMatches)
{
    public static string IdFor(Product p) => $"{p.MerchantId}:{p.Id}";
}

public sealed record ExcludedOffer(string OfferId, string ProductName, string MerchantName, IReadOnlyList<string> Reasons);
