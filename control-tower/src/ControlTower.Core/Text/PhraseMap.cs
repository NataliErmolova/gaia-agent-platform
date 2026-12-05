using System.Text.RegularExpressions;

namespace ControlTower.Core.Text;

/// <summary>A part of the user's instruction and the mandate field it became. Used by the demo to draw the mapping.</summary>
public sealed record Phrase(string Text, string Field, int Start, int Length);

/// <summary>
/// Finds which words of the instruction became which mandate field. Display only: the mandate's fields are what is
/// signed and checked; this just points at the words they came from. Phrases that aren't found are left out.
/// </summary>
public static class PhraseMap
{
    private static readonly (string Field, Regex Pattern)[] Patterns =
    [
        ("category", new(@"(wireless )?headphones|(უსადენო )?ყურსასმენ\w*", RegexOptions.IgnoreCase)),
        ("required_features", new(@"(with )?noise[- ]cancell?ing|ხმაურის ჩახშობ\w*", RegexOptions.IgnoreCase)),
        ("max_total", new(@"max(imum)? \d+ (GEL|lari)( including delivery)?|მაქსიმუმ \d+ ლარ\w*( მიწოდების ჩათვლით)?", RegexOptions.IgnoreCase)),
        ("deliver_by", new(@"deliver(ed|y)? within [^,.;]+|მიწოდება [^,.;]*კვირა\w*|[^,.;]*კვირაში", RegexOptions.IgnoreCase)),
        ("max_monthly", new(@"installments? (are )?ok[^.;]*|განვადება[^.;]*", RegexOptions.IgnoreCase)),
        ("auto_buy_limit", new(@"buy (it )?by yourself[^.]*|\d+ ლარამდე იყიდე[^.]*", RegexOptions.IgnoreCase)),
    ];

    public static List<Phrase> Find(string? instruction)
    {
        var list = new List<Phrase>();
        if (string.IsNullOrWhiteSpace(instruction)) return list;
        foreach (var (field, re) in Patterns)
        {
            var m = re.Match(instruction);
            if (!m.Success) continue;
            var lead = m.Value.Length - m.Value.TrimStart().Length;
            var text = m.Value.Trim();
            list.Add(new Phrase(text, field, m.Index + lead, text.Length));
        }
        return list.OrderBy(p => p.Start).ToList();
    }
}
