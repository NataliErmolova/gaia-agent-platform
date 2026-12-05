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
    string Instruction);

/// <summary>A mandate plus its signature. <see cref="PublicKeyPem"/> is the user's device key (ES256).</summary>
public sealed record Mandate(string Id, MandateTerms Terms, string Signature, string PublicKeyPem, DateTimeOffset CreatedAt);
