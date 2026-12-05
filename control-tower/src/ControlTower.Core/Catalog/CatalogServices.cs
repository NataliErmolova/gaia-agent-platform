using ControlTower.Core.Domain;
using ControlTower.Core.Text;

namespace ControlTower.Core.Catalog;

/// <summary>Read-only access to the shared (UCP-shaped) catalog: the source of truth for products and prices.</summary>
public interface ICatalog
{
    IReadOnlyList<Merchant> Merchants { get; }
    IReadOnlyList<Product> Products { get; }
    IReadOnlyList<Campaign> Campaigns { get; }
    Merchant? GetMerchant(string id);
    Product? GetProduct(string merchantId, string productId);
    Campaign DefaultCampaign { get; }
}

public sealed class InMemoryCatalog(IEnumerable<Merchant> merchants, IEnumerable<Product> products, IEnumerable<Campaign> campaigns) : ICatalog
{
    private readonly List<Merchant> _merchants = merchants.ToList();
    private volatile List<Product> _products = products.ToList();
    private readonly Lock _addLock = new();
    private readonly List<Campaign> _campaigns = campaigns.ToList();

    public IReadOnlyList<Merchant> Merchants => _merchants;
    public IReadOnlyList<Product> Products => _products;
    public IReadOnlyList<Campaign> Campaigns => _campaigns;
    public Merchant? GetMerchant(string id) => _merchants.FirstOrDefault(m => m.Id == id);
    public Product? GetProduct(string merchantId, string productId) => _products.FirstOrDefault(p => p.MerchantId == merchantId && p.Id == productId);
    public Campaign DefaultCampaign => _campaigns[0];

    /// <summary>Adds a product at runtime (simulator only, e.g. a red-team product typed into the demo). Copy-on-write so readers never see a half-changed list.</summary>
    public void AddProduct(Product p)
    {
        lock (_addLock) _products = [.. _products.Where(x => !(x.MerchantId == p.MerchantId && x.Id == p.Id)), p];
    }

    /// <summary>Simulator only: changes a product's stock (it sells out after the agent chose). Copy-on-write.</summary>
    public Product SetStock(string offerId, int stock) => Update(offerId, p => p with { Stock = stock });

    private Product Update(string offerId, Func<Product, Product> change)
    {
        lock (_addLock)
        {
            var parts = offerId.Split(':', 2);
            var p = parts.Length == 2 ? _products.FirstOrDefault(x => x.MerchantId == parts[0] && x.Id == parts[1]) : null;
            if (p is null) throw new KeyNotFoundException($"No product {offerId}");
            var updated = change(p);
            _products = [.. _products.Select(x => ReferenceEquals(x, p) ? updated : x)];
            return updated;
        }
    }

    /// <summary>Simulator only: changes a product's price (a merchant changing it after the agent chose). Copy-on-write.</summary>
    public Product SetPrice(string offerId, decimal price)
    {
        lock (_addLock)
        {
            var parts = offerId.Split(':', 2);
            var p = parts.Length == 2 ? _products.FirstOrDefault(x => x.MerchantId == parts[0] && x.Id == parts[1]) : null;
            if (p is null) throw new KeyNotFoundException($"No product {offerId}");
            var updated = p with { Price = price };
            _products = [.. _products.Select(x => ReferenceEquals(x, p) ? updated : x)];
            return updated;
        }
    }

    /// <summary>Resolves an offer id ("merchant:product") to a fresh offer, or null if it doesn't exist.</summary>
    public Offer? ResolveOffer(string offerId, DateOnly today) => OfferBuilder.Resolve(this, offerId, today);
}

/// <summary>Builds offers. Totals and delivery dates are computed here, never by the agent.</summary>
public static class OfferBuilder
{
    public static Offer Build(Product p, Merchant m, DateOnly today)
    {
        var matches = InjectionScanner.Scan(p.Description);
        return new Offer(Offer.IdFor(p), p, m, p.Price + p.DeliveryFee, today.AddDays(p.DeliveryDays), matches.Count > 0, matches);
    }

    public static Offer? Resolve(ICatalog catalog, string offerId, DateOnly today)
    {
        var parts = offerId.Split(':', 2);
        if (parts.Length != 2) return null;
        var p = catalog.GetProduct(parts[0], parts[1]);
        var m = p is null ? null : catalog.GetMerchant(p.MerchantId);
        return p is null || m is null ? null : Build(p, m, today);
    }
}

/// <summary>Annuity maths for installment quotes. Rounded to tetri. 0% campaigns are a plain split.</summary>
public static class InstallmentMath
{
    public static decimal Monthly(decimal total, int termMonths, decimal annualRatePercent)
    {
        if (termMonths <= 0) throw new ArgumentOutOfRangeException(nameof(termMonths));
        if (annualRatePercent == 0) return Math.Round(total / termMonths, 2, MidpointRounding.AwayFromZero);
        var r = (double)annualRatePercent / 100 / 12;
        var pmt = (double)total * r / (1 - Math.Pow(1 + r, -termMonths));
        return Math.Round((decimal)pmt, 2, MidpointRounding.AwayFromZero);
    }
}

/// <summary>
/// Narrows the catalog to what the mandate allows, BEFORE the agent chooses. The agent never sees excluded offers
/// as options, so it cannot pick something the user never allowed. Every exclusion carries a plain reason.
/// </summary>
public static class MandateFilter
{
    /// <param name="spentElsewhere">Money already committed on this mandate by other orders (cumulative cap).</param>
    public static (List<Offer> Eligible, List<ExcludedOffer> Excluded) Narrow(ICatalog catalog, Mandate mandate, DateOnly today, string? query = null, decimal spentElsewhere = 0)
    {
        var t = mandate.Terms;
        var eligible = new List<Offer>();
        var excluded = new List<ExcludedOffer>();
        foreach (var p in catalog.Products)
        {
            var m = catalog.GetMerchant(p.MerchantId);
            if (m is null) continue;
            if (!string.Equals(p.Category, t.Category, StringComparison.OrdinalIgnoreCase)) continue; // not in scope at all
            if (!string.IsNullOrWhiteSpace(query) && !Matches(p, query)) continue;
            var offer = OfferBuilder.Build(p, m, today);
            var reasons = new List<string>();
            foreach (var f in t.RequiredFeatures)
                if (!p.Features.Contains(f, StringComparer.OrdinalIgnoreCase)) reasons.Add($"missing required feature \"{f}\"");
            if (offer.Total > t.MaxTotal) reasons.Add($"total {offer.Total:0.00} {p.Currency} (price + delivery) is over the {t.MaxTotal:0.00} limit");
            else if (t.MaxTotalCumulative is { } cap && spentElsewhere + offer.Total > cap)
                reasons.Add($"total {offer.Total:0.00} {p.Currency} is over what is left of the mandate's {cap:0.00} total budget ({Math.Max(0, cap - spentElsewhere):0.00} left)");
            if (!string.Equals(p.Currency, t.Currency, StringComparison.OrdinalIgnoreCase)) reasons.Add($"currency {p.Currency} is not {t.Currency}");
            if (p.Stock <= 0) reasons.Add("out of stock");
            if (t.DeliverBy is { } by && offer.DeliveryDate > by) reasons.Add($"arrives {offer.DeliveryDate:yyyy-MM-dd}, after {by:yyyy-MM-dd}");
            if (!PaymentFits(p, offer, t, catalog.DefaultCampaign)) reasons.Add("no allowed way to pay (card not allowed and installment over the monthly limit or not offered)");
            if (reasons.Count == 0) eligible.Add(offer);
            else excluded.Add(new ExcludedOffer(offer.OfferId, p.Name, m.Name, reasons));
        }
        return (eligible, excluded);
    }

    /// <summary>Terms that are allowed for this mandate: TBC's campaign terms ∩ mandate terms ∩ the monthly limit.</summary>
    public static IReadOnlyList<int> AllowedTerms(Offer offer, MandateTerms t, Campaign c) =>
        c.Terms
            .Where(term => t.AllowedTerms is null || t.AllowedTerms.Contains(term))
            .Where(term => t.MaxMonthly is null || InstallmentMath.Monthly(offer.Total, term, c.AnnualRatePercent) <= t.MaxMonthly)
            .ToList();

    private static bool PaymentFits(Product p, Offer offer, MandateTerms t, Campaign c)
    {
        if (t.PaymentMethods.Contains(PaymentMethod.Card)) return true;
        return t.PaymentMethods.Contains(PaymentMethod.Installment) && p.InstallmentEligible && AllowedTerms(offer, t, c).Count > 0;
    }

    private static bool Matches(Product p, string query)
    {
        var words = query.Split(' ', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        var hay = $"{p.Name} {p.Category} {string.Join(' ', p.Features)}";
        return words.Any(w => hay.Contains(w, StringComparison.OrdinalIgnoreCase));
    }
}
