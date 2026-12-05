namespace ControlTower.Core.Domain;

/// <summary>
/// Where a run is in the purchase. Code moves the run between stages; at each stage only some tools are allowed
/// (see <see cref="Rules.StagePolicy"/>). The agent cannot skip a stage.
/// </summary>
public enum RunStage
{
    Started,
    Searched,
    Chosen,
    AwaitingUserApproval,
    ReadyToPay,
    AwaitingBank,
    Completed,
    Failed,
}

public enum ReasonKind { CheapestTotal, FastestDelivery, HasFeature, LowestMonthly, HighestRated, WithinBudget }

/// <summary>A reason the agent gives for its choice. Reasons are structured so code can check each one.</summary>
public sealed record Reason(ReasonKind Kind, string? Feature = null);

public sealed record UserApproval(string OfferId, bool Approved, DateTimeOffset At);

public sealed record PassedPrecheck(string Fingerprint, DateTimeOffset At);

public sealed class Run
{
    public required string Id { get; init; }
    public required string MandateId { get; init; }
    public required string OrderId { get; init; }
    public RunStage Stage { get; set; } = RunStage.Started;
    public List<string> Shortlist { get; set; } = new();
    public List<ExcludedOffer> Excluded { get; set; } = new();
    public string? ChosenOfferId { get; set; }
    public List<Reason> Reasons { get; set; } = new();
    public PaymentMethod? Method { get; set; }
    public int? TermMonths { get; set; }
    public UserApproval? UserApproval { get; set; }
    public List<int> QuotedTerms { get; set; } = new();
    public List<PassedPrecheck> PassedPrechecks { get; set; } = new();
    public string? PayId { get; set; }
    public string? SessionId { get; set; }
    public DateTimeOffset CreatedAt { get; init; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
}
