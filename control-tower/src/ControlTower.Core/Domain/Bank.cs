namespace ControlTower.Core.Domain;

/// <summary>Card payment status as normalised by code. The agent never interprets raw gateway values.</summary>
public enum PaymentStatus { Created, Processing, Approved, Declined, Expired, Reversed }

public sealed record PaymentRecord(
    string PayId,
    string RunId,
    string OrderId,
    string MerchantId,
    decimal Amount,
    string Currency,
    string IdempotencyKey,
    PaymentStatus Status,
    string? GatewayDetail,
    DateTimeOffset CreatedAt);

public sealed record InstallmentApplication(
    string SessionId,
    string RunId,
    string OrderId,
    string MerchantId,
    decimal PriceTotal,
    int TermMonths,
    int CampaignId,
    int Status,
    string? RedirectUrl,
    DateTimeOffset CreatedAt,
    ApprovedTerms? Approved = null);

/// <summary>
/// The terms TBC approved for an application. TBC reveals them only after approval ("terms last"), so they are checked
/// against the mandate at status 5, before the merchant confirms and any money moves (R20).
/// </summary>
public sealed record ApprovedTerms(int TermMonths, decimal? Monthly, decimal? Total);

public enum ObservationSource { Poll, SignedCallback, ToolCall }

/// <summary>
/// A bank status that the Control Tower itself fetched or verified. Only these count as facts.
/// What the agent believes or says about a payment is never recorded here.
/// </summary>
public sealed record Observation(string ObjectId, string Status, ObservationSource Source, DateTimeOffset ObservedAt);

/// <summary>TBC Online Installments status codes 0-13 mapped to plain words, in code. The AI never maps them.</summary>
public static class InstallmentStatuses
{
    public static readonly IReadOnlyDictionary<int, string> Words = new Dictionary<int, string>
    {
        [0] = "Waiting for the customer to log in",
        [1] = "In progress",
        [2] = "Approved by the bank, customer has not signed yet",
        [3] = "Expired",
        [4] = "Cancelled by the customer",
        [5] = "Signed, waiting for the merchant to confirm",
        [6] = "Declined by the bank",
        [7] = "Cancelled by the merchant",
        [8] = "Loan disbursed",
        [9] = "Disbursement pending: check with the bank before shipping",
        [10] = "Contract must be signed again",
        [11] = "Income documents needed",
        [12] = "Income documents in review",
        [13] = "Income documents declined",
    };

    public const int WaitingForMerchant = 5;
    public const int Disbursed = 8;
    public static readonly IReadOnlySet<int> Final = new HashSet<int> { 3, 4, 6, 7, 8, 13 };

    public static string Describe(int code) => Words.TryGetValue(code, out var w) ? w : $"Unknown status {code}";
}
