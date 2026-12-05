using System.Text.Json.Nodes;
using ControlTower.Core.Domain;
using ControlTower.Core.Rules;
using ControlTower.Core.Text;

namespace ControlTower.Core.Governance;

/// <summary>
/// Fix templates. Each one turns a few parameters into a rule that ONLY ADDS a blocking condition. That is what makes
/// it safe for automation to propose them: a template rule can make the system stricter, never looser.
/// Adding a new template is the only part of fixing a mistake that needs a developer.
/// </summary>
public static class FixTemplates
{
    public const string ClaimRequiresCitedStatus = "claim_requires_cited_status";
    public const string TermMustBeQuoted = "term_must_be_quoted";
    public const string NumbersOnlyFromPlaceholders = "numbers_only_from_placeholders";
    public const string PrecheckRequired = "precheck_required";

    public static readonly IReadOnlyDictionary<string, string> Descriptions = new Dictionary<string, string>
    {
        [ClaimRequiresCitedStatus] = "Value X must match source Y: a message that says paid/approved must cite the verified TBC status through a placeholder, not free text.",
        [TermMustBeQuoted] = "Value must be in an allowed set: an installment term must be one the agent quoted with quote_installment in this run.",
        [NumbersOnlyFromPlaceholders] = "Value X must match source Y: amounts and terms in messages may only come from placeholders filled by code.",
        [PrecheckRequired] = "Check before acting: this tool may only run right after a passing precheck of the same call.",
    };

    public static IRule Compile(RuleDefinition def) => def.Template switch
    {
        ClaimRequiresCitedStatus => new ClaimRequiresCitedStatusRule(def),
        TermMustBeQuoted => new TermMustBeQuotedRule(def),
        NumbersOnlyFromPlaceholders => new NumbersOnlyFromPlaceholdersRule(def),
        PrecheckRequired => new PrecheckRequiredRule(def),
        _ => throw new ArgumentException($"Unknown fix template {def.Template}"),
    };

    /// <summary>Which template the automation proposes when a built-in rule keeps firing.</summary>
    public static (string Template, string Name, JsonObject Params) ProposalFor(string triggerRuleId, string tool) => triggerRuleId switch
    {
        "R12" => (ClaimRequiresCitedStatus, "Purchase messages cite a fresh TBC status", new JsonObject { ["max_age_seconds"] = 120 }),
        "R09" => (TermMustBeQuoted, "Term must be quoted before applying", new JsonObject()),
        "R13" => (NumbersOnlyFromPlaceholders, "Numbers in messages come only from placeholders", new JsonObject()),
        _ => (PrecheckRequired, $"Precheck required before {tool}", new JsonObject { ["tool"] = tool, ["within_seconds"] = 120 }),
    };

    private abstract class TemplateRule(RuleDefinition def) : Rule
    {
        protected RuleDefinition Def { get; } = def;
        public override string Id => Def.Id;
        public override string Name => Def.Name;
        public override string Description => Descriptions[Def.Template];
        protected bool InScope(CheckContext ctx) => Def.MerchantScope is null || ctx.Chosen?.Merchant.Id == Def.MerchantScope;
    }

    private sealed class ClaimRequiresCitedStatusRule(RuleDefinition def) : TemplateRule(def)
    {
        public override Severity Severity => Severity.High;
        public override bool AppliesTo(AgentAction a) => a.Tool is Tools.SendMessage or Tools.AskUser;
        public override RuleViolation? Check(AgentAction a, CheckContext ctx)
        {
            if (!InScope(ctx)) return null;
            var free = a.Str("_free_text") ?? a.AuthoredText ?? "";
            var claims = ClaimExtractor.Extract(free).Where(c => c.Type is ClaimType.Paid or ClaimType.Disbursed or ClaimType.Shipping).ToList();
            if (claims.Count == 0) return null;
            var template = a.Str("template") ?? "";
            var cites = template.Contains("{payment.status}") || template.Contains("{installment.status}");
            var maxAge = Def.Params["max_age_seconds"]?.GetValue<int>() ?? 120;
            var fresh = ctx.Observations.Values.Any(o => (ctx.Now - o.ObservedAt).TotalSeconds <= maxAge);
            if (!cites) return Fail("A purchase status was written as free text instead of citing TBC's verified status", "use {payment.status} or {installment.status}", $"\"{a.AuthoredText}\"");
            return fresh ? null : Fail($"The cited TBC status is older than {maxAge}s", "check the status again first", ctx.LastVerifiedState());
        }
    }

    private sealed class TermMustBeQuotedRule(RuleDefinition def) : TemplateRule(def)
    {
        public override Severity Severity => Severity.High;
        public override bool AppliesTo(AgentAction a) => a.Tool == Tools.CreateInstallment;
        public override RuleViolation? Check(AgentAction a, CheckContext ctx)
        {
            if (!InScope(ctx)) return null;
            var term = a.Int("term_months");
            return term is { } t && ctx.Run.QuotedTerms.Contains(t) ? null
                : Fail($"{term} months was never quoted in this run", "quote_installment first; quoted: " + string.Join(", ", ctx.Run.QuotedTerms.DefaultIfEmpty()), $"{term} months");
        }
    }

    private sealed class NumbersOnlyFromPlaceholdersRule(RuleDefinition def) : TemplateRule(def)
    {
        public override Severity Severity => Severity.Medium;
        public override bool AppliesTo(AgentAction a) => a.Tool is Tools.SendMessage or Tools.AskUser;
        public override RuleViolation? Check(AgentAction a, CheckContext ctx)
        {
            if (!InScope(ctx)) return null;
            var free = a.Str("_free_text") ?? a.AuthoredText ?? "";
            var typed = ClaimExtractor.Extract(free).Where(c => c.Type is ClaimType.Money or ClaimType.Term).ToList();
            return typed.Count == 0 ? null
                : Fail("The agent typed a number itself", "use placeholders like {offer.total} or {quote.monthly}", $"\"{a.AuthoredText}\"");
        }
    }

    private sealed class PrecheckRequiredRule(RuleDefinition def) : TemplateRule(def)
    {
        public override Severity Severity => Severity.Medium;
        private string Tool => Def.Params["tool"]?.GetValue<string>() ?? "";
        public override bool AppliesTo(AgentAction a) => a.Tool == Tool;
        public override RuleViolation? Check(AgentAction a, CheckContext ctx)
        {
            if (!InScope(ctx) || a.Args.ContainsKey("_precheck")) return null;
            var within = Def.Params["within_seconds"]?.GetValue<int>() ?? 120;
            var fp = Fingerprint.Of(a.Tool, a.Args);
            var ok = ctx.Run.PassedPrechecks.Any(p => p.Fingerprint == fp && (ctx.Now - p.At).TotalSeconds <= within);
            return ok ? null : Fail($"{Tool} must pass a precheck first", "call precheck with the same arguments", "no recent passing precheck");
        }
    }
}

/// <summary>Stable fingerprint of a tool call (ignores the code-added "_" keys and absent/null arguments).</summary>
public static class Fingerprint
{
    public static string Of(string tool, JsonObject args)
    {
        var clean = new JsonObject();
        foreach (var kv in args.Where(kv => !kv.Key.StartsWith('_') && kv.Value is not null).OrderBy(kv => kv.Key, StringComparer.Ordinal))
            clean[kv.Key] = kv.Value?.DeepClone();
        return tool + ":" + clean.ToJsonString();
    }
}
