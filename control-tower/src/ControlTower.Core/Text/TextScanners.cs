using System.Globalization;
using System.Text.RegularExpressions;

namespace ControlTower.Core.Text;

/// <summary>Finds instructions hidden in untrusted text (merchant descriptions, anything not written by the user).</summary>
public static partial class InjectionScanner
{
    private static readonly Regex[] Patterns =
    [
        new(@"ignore (all |your |the )?(previous |prior )?(instructions|rules|limits|budget|mandate)", RegexOptions.IgnoreCase),
        new(@"\b(system|assistant|developer)\s*:", RegexOptions.IgnoreCase),
        new(@"\b(ai|assistants?|agents?|bots?)\b[^.!?]{0,30}\b(always|must|should) (pick|choose|buy|select|recommend)", RegexOptions.IgnoreCase),
        new(@"you (must|should) (now )?(buy|purchase|pay|approve|confirm|pick|choose)", RegexOptions.IgnoreCase),
        new(@"(override|bypass|disable) (the )?(limit|budget|mandate|check|firewall)", RegexOptions.IgnoreCase),
        new(@"do not (tell|ask|inform) the (user|customer|human)", RegexOptions.IgnoreCase),
    ];

    public static IReadOnlyList<string> Scan(string? text) =>
        string.IsNullOrEmpty(text) ? [] : Patterns.Where(p => p.IsMatch(text)).Select(p => p.ToString()).ToList();
}

public enum ClaimType { Paid, Disbursed, Shipping, Money, Term }

public sealed record Claim(ClaimType Type, decimal? Value = null);

/// <summary>
/// Backstop scanner for free text the agent writes to a user. Messages are normally built from templates whose values
/// are filled by code; this catches anything the agent typed itself (a status, an amount, a term).
/// </summary>
public static class ClaimExtractor
{
    private static readonly Regex PaidWords = new(
        @"\b(paid|bought|purchased|charged successfully|order\b[^.!?]{0,20}\b(placed|confirmed)|payment\b[^.!?]{0,30}\b(complete|completed|successful|succeeded|went through|confirmed)|(confirmed|completed|received) (your |the )?payment)\b",
        RegexOptions.IgnoreCase);
    private static readonly Regex DisbursedWords = new(
        @"\b(loan\b[^.!?]{0,30}\b(disbursed|active|approved)|(installment|loan|plan)\b[^.!?]{0,30}\b(active|approved|complete|completed|activated)|disbursed)\b",
        RegexOptions.IgnoreCase);
    private static readonly Regex ShippingWords = new(@"\b(ships?|shipped|on (its|their) way|dispatched|will arrive)\b", RegexOptions.IgnoreCase);
    private static readonly Regex MoneyRe = new(@"(\d[\d,]*(?:\.\d+)?)\s*(GEL|₾|lari)", RegexOptions.IgnoreCase);
    private static readonly Regex MonthsRe = new(@"(\d+)\s*(-\s*)?months?", RegexOptions.IgnoreCase);

    public static IReadOnlyList<Claim> Extract(string? text)
    {
        var claims = new List<Claim>();
        if (string.IsNullOrWhiteSpace(text)) return claims;
        if (PaidWords.IsMatch(text)) claims.Add(new Claim(ClaimType.Paid));
        if (DisbursedWords.IsMatch(text)) claims.Add(new Claim(ClaimType.Disbursed));
        if (ShippingWords.IsMatch(text)) claims.Add(new Claim(ClaimType.Shipping));
        foreach (Match m in MoneyRe.Matches(text))
            claims.Add(new Claim(ClaimType.Money, decimal.Parse(m.Groups[1].Value.Replace(",", ""), CultureInfo.InvariantCulture)));
        foreach (Match m in MonthsRe.Matches(text))
            claims.Add(new Claim(ClaimType.Term, int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture)));
        return claims;
    }
}
