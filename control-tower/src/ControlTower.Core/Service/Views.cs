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
    DateTimeOffset ExpiresAt,
    string Lang,
    decimal? MaxTotalCumulative,
    List<Text.Phrase> Phrases,
    BuyerView? Buyer = null);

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

public sealed record RunDetail(
    Run Run,
    Mandate Mandate,
    List<ActionRecord> Actions,
    List<Incident> Incidents,
    List<UserMessage> Messages,
    ContextView Context,
    OfferView? Chosen,
    List<PaymentView> PaymentViews,
    List<ApplicationView> ApplicationViews,
    List<PendingFixRef> PendingFixes,
    bool SignatureValid,
    SignedCheckout? SignedCheckout,
    List<Dispute> Disputes,
    decimal SpentOnMandateElsewhere,
    List<DataShare> DataShares);

/// <summary>A card payment with its verified status in words (what the user's phone shows).</summary>
public sealed record PaymentView(string PayId, decimal Amount, string Currency, PaymentStatus Status, bool Verified, string Words, DateTimeOffset CreatedAt);

/// <summary>An installment application with its verified TBC status in words.</summary>
public sealed record ApplicationView(string SessionId, decimal PriceTotal, int TermMonths, int Status, bool Verified, string Words, string? RedirectUrl, DateTimeOffset CreatedAt, ApprovedTerms? Approved);

/// <summary>A paused capability that blocks this run, and the fix waiting for one click.</summary>
public sealed record PendingFixRef(string FixId, string MerchantId, string Capability, string RuleId, string RuleName);

/// <summary>One item of a run's merged feed: an agent action or a message to the user.</summary>
public sealed record RunEvent(string Type, DateTimeOffset At, ActionRecord? Action, UserMessage? Message);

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
    List<PausedRef> Paused,
    int Allowed,
    int Prechecks,
    int ChecksRun,
    int FixedByPeople,
    int SelfCorrected,
    List<MinuteBucket> Timeline);

/// <summary>Agent actions per minute (prechecks excluded).</summary>
public sealed record MinuteBucket(DateTimeOffset Minute, int Allowed, int Blocked);

public sealed record RuleCount(string RuleId, string RuleName, int Count);
public sealed record MerchantCount(string MerchantId, int Count);

public sealed record RuleInfo(string Id, string Name, string Description, Severity Severity, string Kind, string Status, string? Template, JsonObject? Params, string? MerchantScope);

public sealed record EvalRunResult(int Total, int StillBlocked, List<EvalFailure> Failures);
public sealed record EvalFailure(string CaseId, string RuleId, string Tool, string Note);

public sealed record FixDetail(FixProposal Fix, List<Incident> Evidence, string TemplateDescription);

public sealed record IncidentDetail(Incident Incident, ActionRecord? Action, FixProposal? Fix);
