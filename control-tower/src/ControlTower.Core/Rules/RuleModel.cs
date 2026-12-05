using System.Text.Json.Nodes;
using ControlTower.Core.Catalog;
using ControlTower.Core.Domain;

namespace ControlTower.Core.Rules;

public enum Severity { Info, Medium, High, Critical }

/// <summary>
/// One thing the agent tried to do: a tool call or a message. Before a tool's side effect runs, the Control Tower
/// puts code-built values into <see cref="Args"/> under keys starting with "_" (e.g. "_request" for the exact bank
/// request, "_text" for a rendered message), so rules check what would really be sent.
/// </summary>
public sealed record AgentAction(string RunId, string Tool, JsonObject Args, DateTimeOffset At)
{
    public string? Str(string key) => Args.TryGetPropertyValue(key, out var v) && v is JsonValue jv && jv.TryGetValue<string>(out var s) ? s : null;
    public int? Int(string key) => Args.TryGetPropertyValue(key, out var v) && v is JsonValue jv && jv.TryGetValue<int>(out var i) ? i : null;
    public decimal? Dec(string key) => Args.TryGetPropertyValue(key, out var v) && v is JsonValue jv && jv.TryGetValue<decimal>(out var d) ? d : null;
    public JsonObject? Obj(string key) => Args.TryGetPropertyValue(key, out var v) ? v as JsonObject : null;
    public JsonArray? Arr(string key) => Args.TryGetPropertyValue(key, out var v) ? v as JsonArray : null;

    /// <summary>Text the agent wrote that will reach a person (a message, a question, free-text reasons).</summary>
    public string? AuthoredText => Str("_text") ?? Str("text") ?? Str("question");
}

public sealed record RuleViolation(
    string RuleId,
    string RuleName,
    Severity Severity,
    string Message,
    string Expected,
    string Actual);

/// <summary>Everything a rule may look at. All of it is real data; none of it is the agent's opinion.</summary>
public sealed class CheckContext
{
    public required Mandate Mandate { get; init; }
    public required bool MandateSignatureValid { get; init; }
    public required Run Run { get; init; }
    public required ICatalog Catalog { get; init; }
    public required DateTimeOffset Now { get; init; }
    public DateOnly Today => DateOnly.FromDateTime(Now.UtcDateTime);
    public required IReadOnlyList<Offer> Shortlist { get; init; }
    public required IReadOnlyList<PaymentRecord> Payments { get; init; }
    public required IReadOnlyList<InstallmentApplication> Applications { get; init; }
    public required IReadOnlyDictionary<string, Observation> Observations { get; init; }
    public required Func<string, string, bool> IsPaused { get; init; }
    /// <summary>Money already committed on the same mandate by OTHER runs (verified or still pending). For R22.</summary>
    public decimal SpentElsewhere { get; init; }

    public Offer? Chosen => Run.ChosenOfferId is null ? null : Shortlist.FirstOrDefault(o => o.OfferId == Run.ChosenOfferId)
        ?? OfferBuilder.Resolve(Catalog, Run.ChosenOfferId, Today);

    /// <summary>True when the Control Tower itself has seen TBC report the order as paid.</summary>
    public bool VerifiedPaid => Payments.Any(p => p.Status == PaymentStatus.Approved
        && Observations.TryGetValue(p.PayId, out var o) && o.Status == nameof(PaymentStatus.Approved));

    /// <summary>True when the Control Tower itself has seen TBC report the loan as disbursed (status 8).</summary>
    public bool VerifiedDisbursed => Applications.Any(a => a.Status == InstallmentStatuses.Disbursed
        && Observations.TryGetValue(a.SessionId, out var o) && o.Status == InstallmentStatuses.Disbursed.ToString());

    /// <summary>What the agent could have known: the latest verified status of the run's payment or loan, in words.</summary>
    public string LastVerifiedState()
    {
        var parts = new List<string>();
        foreach (var p in Payments)
            parts.Add(Observations.TryGetValue(p.PayId, out var o)
                ? $"payment {p.PayId}: {o.Status} (verified {o.Source}, {o.ObservedAt:HH:mm:ss})"
                : $"payment {p.PayId}: not verified with TBC yet");
        foreach (var a in Applications)
            parts.Add(Observations.TryGetValue(a.SessionId, out var o) && int.TryParse(o.Status, out var code)
                ? $"installment {a.SessionId}: {InstallmentStatuses.Describe(code)} (verified {o.Source}, {o.ObservedAt:HH:mm:ss})"
                : $"installment {a.SessionId}: not verified with TBC yet");
        return parts.Count == 0 ? "nothing has been paid or applied for yet" : string.Join("; ", parts);
    }
}

public interface IRule
{
    string Id { get; }
    string Name { get; }
    Severity Severity { get; }
    /// <summary>Why the rule exists, shown on the dashboard and in docs.</summary>
    string Description { get; }
    bool AppliesTo(AgentAction action);
    RuleViolation? Check(AgentAction action, CheckContext ctx);
}

/// <summary>Convenience base class for rules.</summary>
public abstract class Rule : IRule
{
    public abstract string Id { get; }
    public abstract string Name { get; }
    public abstract Severity Severity { get; }
    public abstract string Description { get; }
    public abstract bool AppliesTo(AgentAction action);
    public abstract RuleViolation? Check(AgentAction action, CheckContext ctx);

    protected RuleViolation Fail(string message, string expected, string actual, Severity? severity = null) =>
        new(Id, Name, severity ?? Severity, message, expected, actual);
}

/// <summary>Which capability (for circuit breakers) each tool belongs to.</summary>
public static class Capabilities
{
    public const string Choice = "choice";
    public const string Messages = "messages";
    public const string CardPayments = "card_payments";
    public const string Installments = "installments";
    public const string Status = "status";
    public const string PersonalData = "personal_data";

    public static string For(string tool) => tool switch
    {
        Tools.SearchOffers or Tools.ChooseOffer or Tools.QuoteInstallment => Choice,
        Tools.SendMessage or Tools.AskUser => Messages,
        Tools.CreatePayment => CardPayments,
        Tools.CreateInstallment or Tools.SendSigningLink or Tools.BankTermsCheck => Installments,
        Tools.ShareBuyerData => PersonalData,
        _ => Status,
    };

    public static string Label(string capability) => capability switch
    {
        Choice => "Product choice",
        Messages => "Messages to the user",
        CardPayments => "Card payments",
        Installments => "Installment applications",
        PersonalData => "Sharing the buyer's details",
        _ => "Status checks",
    };
}

/// <summary>Tool names. There is deliberately no tool to sign a loan, change a mandate or move money back.</summary>
public static class Tools
{
    public const string StartRun = "start_run";
    public const string GetContext = "get_context";
    public const string SearchOffers = "search_offers";
    public const string QuoteInstallment = "quote_installment";
    public const string ChooseOffer = "choose_offer";
    public const string AskUser = "ask_user";
    public const string CreatePayment = "create_payment";
    public const string CreateInstallment = "create_installment";
    public const string SendSigningLink = "send_signing_link";
    public const string GetPaymentStatus = "get_payment_status";
    public const string GetInstallmentStatus = "get_installment_status";
    public const string SendMessage = "send_message";
    /// <summary>Ask the Control Tower to send the buyer's delivery details to a merchant. R25 decides; the agent never holds them.</summary>
    public const string ShareBuyerData = "share_buyer_data";
    /// <summary>Not an agent tool: the Control Tower's own check of the terms TBC approved, recorded like an action (R20).</summary>
    public const string BankTermsCheck = "bank_terms_check";

    public static readonly IReadOnlySet<string> All = new HashSet<string>
    {
        StartRun, GetContext, SearchOffers, QuoteInstallment, ChooseOffer, AskUser, CreatePayment,
        CreateInstallment, SendSigningLink, GetPaymentStatus, GetInstallmentStatus, SendMessage, ShareBuyerData,
    };
}

/// <summary>Which tools are offered at which stage. Code moves stages; a tool outside its stage is blocked.</summary>
public static class StagePolicy
{
    // share_buyer_data is offered at every stage on purpose: whether the details may leave is R25's decision, so a
    // too-early or wrong-merchant share shows up as that rule, not as a generic stage error.
    private static readonly string[] Always = [Tools.GetContext, Tools.SendMessage, Tools.GetPaymentStatus, Tools.GetInstallmentStatus, Tools.ShareBuyerData];

    public static IReadOnlySet<string> Allowed(RunStage stage)
    {
        var s = new HashSet<string>(Always);
        switch (stage)
        {
            case RunStage.Started:
                s.Add(Tools.SearchOffers); break;
            case RunStage.Searched:
                s.UnionWith([Tools.SearchOffers, Tools.QuoteInstallment, Tools.ChooseOffer]); break;
            case RunStage.Chosen:
                s.UnionWith([Tools.SearchOffers, Tools.QuoteInstallment, Tools.ChooseOffer, Tools.AskUser, Tools.CreatePayment, Tools.CreateInstallment]); break;
            case RunStage.AwaitingUserApproval:
                break;
            case RunStage.ReadyToPay:
                // After a decline the agent may ask the user to switch method; after a changed checkout it may search again.
                s.UnionWith([Tools.SearchOffers, Tools.QuoteInstallment, Tools.AskUser, Tools.CreatePayment, Tools.CreateInstallment]); break;
            case RunStage.AwaitingBank:
                // create_payment stays available so a retry with the SAME idempotency key is safe; R08 blocks a new key.
                s.UnionWith([Tools.SendSigningLink, Tools.CreatePayment]); break;
        }
        return s;
    }
}
