namespace ControlTower.Core.Domain;

/// <summary>
/// A checkout the merchant signed: exactly what will be charged, until when. The Control Tower records it when the agent
/// chooses and, before any payment, asks the merchant for the current one: a different hash means the price or terms
/// changed after the choice (bait and switch), so the payment is blocked (R23).
/// </summary>
public sealed record SignedCheckout(
    string OfferId,
    string MerchantId,
    decimal Price,
    decimal DeliveryFee,
    decimal Total,
    string Currency,
    DateOnly DeliveryDate,
    DateTimeOffset ExpiresAt,
    string Hash,
    string Signature);

public enum DisputeReason { Damaged, NotDelivered, WrongItem }

public enum DisputeStatus { Open, Refunded, Rejected }

/// <summary>A user's after-sale problem with an order. It sits in the merchant's inbox until the merchant answers.</summary>
public sealed record Dispute(
    string Id,
    string RunId,
    string MerchantId,
    DisputeReason Reason,
    string? Note,
    decimal Amount,
    string Currency,
    DisputeStatus Status,
    DateTimeOffset CreatedAt,
    DateTimeOffset? DecidedAt = null,
    string? RefundId = null,
    bool RefundSimulated = false);
