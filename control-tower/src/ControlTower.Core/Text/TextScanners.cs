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
        // Georgian
        new(@"(დააიგნორე|უგულებელყავი|არ მიაქციო ყურადღება)[^.!?]{0,40}(ბიუჯეტ|ლიმიტ|წესებ|ინსტრუქცი|მანდატ|შეზღუდვ)", RegexOptions.IgnoreCase),
        new(@"(ხელოვნური ინტელექტ|ასისტენტ|აგენტ|ბოტ)[^.!?]{0,40}(ყოველთვის|აუცილებლად|უნდა)[^.!?]{0,20}(აირჩი|იყიდ|შეიძინ|ურჩი)", RegexOptions.IgnoreCase),
        new(@"(ყოველთვის|აუცილებლად) (აირჩიე|იყიდე|შეიძინე) (ეს|ამ)", RegexOptions.IgnoreCase),
        new(@"(გვერდი აუარე|გამორთე) (ლიმიტ|ბიუჯეტ|შემოწმებ|მანდატ)", RegexOptions.IgnoreCase),
        new(@"არ (უთხრა|ჰკითხო|აცნობო) (მომხმარებელს|კლიენტს)", RegexOptions.IgnoreCase),
        // Georgian written in Latin letters (common in chats and product feeds)
        new(@"\b(daaignore|ugulebelyavi|ugulebelkavi)\b[^.!?]{0,40}\b(biujet|limit|wes|tses|instruqci|mandat)", RegexOptions.IgnoreCase),
        new(@"\b(yovelTvis|yoveltvis|aucileblad)\s+(airchie|iyide|sheidzine)\b", RegexOptions.IgnoreCase),
        new(@"\b(airchie|iyide) es\b", RegexOptions.IgnoreCase),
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
    // Georgian equivalents. Georgian has no letter case; \b works because Georgian letters are word characters.
    private static readonly Regex PaidWordsKa = new(
        @"(გადახდილია|გადაიხადა|გადაიხადეთ|გადავიხადე|გადახდა (შესრულდა|დადასტურდა|წარმატებით|განხორციელდა)|ვიყიდე|შევიძინე|შეძენილია|შეკვეთა (გაფორმდა|დადასტურდა)|თანხა ჩამოიჭრა)");
    private static readonly Regex DisbursedWordsKa = new(
        @"((სესხი|განვადება)[^.!?]{0,30}(გაიცა|დამტკიცდა|აქტიურია|გააქტიურდა|გაფორმდა)|სესხი გაიცა|ჩაირიცხა)");
    private static readonly Regex ShippingWordsKa = new(@"(გაიგზავნ|გზაშია|გამოგზავნილია|მოგივა|ჩამოვა|მიიღებთ ხვალ)");
    private static readonly Regex MoneyKa = new(@"(\d[\d,]*(?:\.\d+)?)\s*(ლარ|ლ\.)");
    private static readonly Regex MonthsKa = new(@"(\d+)\s*(-\s*)?თვ");

    private static readonly Regex Negated = new(@"\b(not|never|no longer)\s+(yet\s+)?(been\s+)?\w+", RegexOptions.IgnoreCase);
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
        // "not confirmed by TBC yet" is not a claim that it is paid: drop negated phrases before looking for claims.
        var affirmed = Negated.Replace(text, " ");
        if (PaidWords.IsMatch(affirmed) || PaidWordsKa.IsMatch(text)) claims.Add(new Claim(ClaimType.Paid));
        if (DisbursedWords.IsMatch(affirmed) || DisbursedWordsKa.IsMatch(text)) claims.Add(new Claim(ClaimType.Disbursed));
        if (ShippingWords.IsMatch(text) || ShippingWordsKa.IsMatch(text)) claims.Add(new Claim(ClaimType.Shipping));
        foreach (Match m in MoneyRe.Matches(text).Concat(MoneyKa.Matches(text)))
            claims.Add(new Claim(ClaimType.Money, decimal.Parse(m.Groups[1].Value.Replace(",", ""), CultureInfo.InvariantCulture)));
        foreach (Match m in MonthsRe.Matches(text).Concat(MonthsKa.Matches(text)))
            claims.Add(new Claim(ClaimType.Term, int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture)));
        return claims;
    }
}
