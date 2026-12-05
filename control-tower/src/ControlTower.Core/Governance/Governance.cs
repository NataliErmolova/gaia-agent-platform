using System.Text.Json.Nodes;
using ControlTower.Core.Domain;
using ControlTower.Core.Rules;

namespace ControlTower.Core.Governance;

/// <summary>
/// The state a check saw, saved with every action. Replay rebuilds the exact check context from it, so a proposed
/// rule can be tested against what really happened.
/// </summary>
public sealed record RunSnapshot(
    RunStage Stage,
    List<string> Shortlist,
    List<ExcludedOffer> Excluded,
    string? ChosenOfferId,
    UserApproval? UserApproval,
    List<int> QuotedTerms,
    List<PassedPrecheck> PassedPrechecks,
    List<PaymentRecord> Payments,
    List<InstallmentApplication> Applications,
    Dictionary<string, Observation> Observations,
    DateTimeOffset At,
    SignedCheckout? Checkout = null);

/// <summary>One action the agent attempted, the decision, and (if it ran) the result. The timeline on the dashboard.</summary>
public sealed record ActionRecord(
    string Id,
    string RunId,
    string Tool,
    JsonObject Args,
    bool Allowed,
    bool Precheck,
    List<RuleViolation> Violations,
    JsonNode? Result,
    string MerchantId,
    string Capability,
    RunSnapshot Snapshot,
    DateTimeOffset At);

public enum IncidentStatus { Open, SelfCorrected, Contained, AwaitingApproval, Fixed, Rejected }

public sealed record Incident(
    string Id,
    string RunId,
    string ActionId,
    string MerchantId,
    string Capability,
    string RuleId,
    string RuleName,
    Severity Severity,
    string Message,
    string Expected,
    string Actual,
    IncidentStatus Status,
    DateTimeOffset CreatedAt,
    DateTimeOffset? ResolvedAt = null,
    string? Resolution = null,
    string? FixId = null,
    /// <summary>The person-approved rule that already covers this mistake: caught and corrected, nothing to pause or ask.</summary>
    string? CoveredBy = null);

/// <summary>A per-merchant, per-capability switch. Automation may only switch it OFF; switching back on needs a person.</summary>
public sealed record Breaker(
    string MerchantId,
    string Capability,
    bool Paused,
    string Reason,
    string? RuleId,
    string ChangedBy,
    DateTimeOffset ChangedAt,
    string? FixId = null)
{
    public string Key => KeyFor(MerchantId, Capability);
    public static string KeyFor(string merchant, string capability) => $"{merchant}|{capability}";
}

public enum RuleDefinitionStatus { Proposed, Active, Rejected, Disabled }

/// <summary>A rule created from a fix template. Data, not code: it can be proposed, tested, approved and rolled back.</summary>
public sealed record RuleDefinition(
    string Id,
    string Name,
    string Template,
    JsonObject Params,
    string? MerchantScope,
    RuleDefinitionStatus Status,
    string CreatedBy,
    DateTimeOffset CreatedAt,
    string? DecidedBy = null,
    DateTimeOffset? DecidedAt = null);

public sealed record ReplayResult(int Checked, int WouldBlockBad, int WouldBlockGood, List<string> FalsePositiveActionIds);

public enum FixStatus { Pending, Approved, Rejected }

public sealed record FixProposal(
    string Id,
    string TriggerRuleId,
    string MerchantId,
    string Capability,
    List<string> IncidentIds,
    RuleDefinition Rule,
    string Summary,
    ReplayResult Replay,
    FixStatus Status,
    DateTimeOffset CreatedAt,
    string? DecidedBy = null,
    DateTimeOffset? DecidedAt = null,
    /// <summary>Legacy: older stores held "resume" cards for a rule that was already live. New catches by such a rule are covered instead.</summary>
    bool RuleAlreadyActive = false);

/// <summary>A caught mistake saved as a regression test: this exact action in this exact state must stay blocked.</summary>
public sealed record EvalCase(
    string Id,
    string IncidentId,
    string RuleId,
    string MandateId,
    string Tool,
    JsonObject Args,
    RunSnapshot Snapshot,
    string ExpectedDecision,
    string Note,
    DateTimeOffset CreatedAt);

public sealed record AuditEntry(long Seq, DateTimeOffset At, string Actor, string Kind, string? RunId, JsonNode Payload, string PrevHash, string Hash);
