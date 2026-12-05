using System.Text.Json.Nodes;
using ControlTower.Core.Domain;
using ControlTower.Core.Governance;
using ControlTower.Core.Rules;

namespace ControlTower.Core.Service;

/// <summary>The envelope every MCP tool returns (see docs/api.md).</summary>
public sealed record ToolOutcome(
    bool Allowed,
    RunStage Stage,
    JsonNode? Result,
    List<RuleViolation> Violations,
    string? Facts,
    List<string> Next);

/// <summary>Merchant-written text, wrapped so the agent sees it as data.</summary>
public sealed record UntrustedText(bool Untrusted, string Note, string Text, bool ContainsInstructions);

/// <summary>What the agent sees of an offer. Every value was computed or looked up by code.</summary>
public sealed record OfferView(
    string OfferId,
    string Product,
    string Merchant,
    decimal Price,
    decimal DeliveryFee,
    decimal Total,
    string Currency,
    DateOnly DeliveryDate,
    IReadOnlyList<string> Features,
    double? Rating,
    bool InstallmentEligible,
    IReadOnlyList<int> AllowedTerms,
    string Source,
    UntrustedText MerchantText);

public sealed record MandateView(
    string Id,
    string Instruction,
    string Category,
    IReadOnlyList<string> RequiredFeatures,
    decimal MaxTotal,
    string Currency,
    DateOnly? DeliverBy,
    IReadOnlyList<PaymentMethod> PaymentMethods,
    decimal? MaxMonthly,
    IReadOnlyList<int>? AllowedTerms,
    decimal AutoBuyLimit,
    DateTimeOffset ExpiresAt);

public sealed record ContextView(
    string RunId,
    string OrderId,
    RunStage Stage,
    MandateView Mandate,
    List<OfferView> Shortlist,
    List<ExcludedOffer> Excluded,
    string? ChosenOfferId,
    List<int> QuotedTerms,
    UserApproval? UserApproval,
    string Verified,
    List<PaymentRecord> Payments,
    List<InstallmentApplication> Applications,
    List<string> AllowedTools);

/// <summary>Something delivered to the user's phone: a message, a Buy request or TBC's signing link.</summary>
public sealed record UserMessage(string Id, string RunId, string Kind, string Text, string? Link, DateTimeOffset At);

public sealed record RunSummary(string Id, string MandateId, string OrderId, RunStage Stage, string? ChosenOfferId, string Instruction, int Actions, int Blocked, DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt);

public sealed record RunDetail(Run Run, Mandate Mandate, List<ActionRecord> Actions, List<Incident> Incidents, List<UserMessage> Messages);

public sealed record CountBy(string Key, int Count);

public sealed record PausedRef(string MerchantId, string Capability);

public sealed record Metrics(
    int Runs,
    int Actions,
    int Blocked,
    int IncidentsOpen,
    double SelfCorrectedPct,
    double? MedianSecondsToFix,
    [property: System.Text.Json.Serialization.JsonPropertyName("errors_per_100_actions")] double ErrorsPer100Actions,
    List<RuleCount> ByRule,
    List<MerchantCount> ByMerchant,
    List<PausedRef> Paused);

public sealed record RuleCount(string RuleId, int Count);
public sealed record MerchantCount(string MerchantId, int Count);

public sealed record RuleInfo(string Id, string Name, string Description, Severity Severity, string Kind, string Status, string? Template, JsonObject? Params, string? MerchantScope);

public sealed record EvalRunResult(int Total, int StillBlocked, List<EvalFailure> Failures);
public sealed record EvalFailure(string CaseId, string RuleId, string Tool, string Note);

public sealed record FixDetail(FixProposal Fix, List<Incident> Evidence, string TemplateDescription);

public sealed record IncidentDetail(Incident Incident, ActionRecord? Action, FixProposal? Fix);
