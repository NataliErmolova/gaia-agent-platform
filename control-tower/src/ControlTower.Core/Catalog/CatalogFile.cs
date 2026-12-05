using ControlTower.Core.Domain;
using ControlTower.Core.Storage;

namespace ControlTower.Core.Catalog;

/// <summary>The seed catalog file (config/catalog.json). In production the catalog is collected from merchants' UCP profiles.</summary>
public sealed record CatalogFile(List<Merchant> Merchants, List<Campaign> Campaigns, List<Product> Products)
{
    public static InMemoryCatalog Load(string path, string? merchantKeyOverride = null)
    {
        var file = Json.Deserialize<CatalogFile>(File.ReadAllText(path));
        var merchants = file.Merchants.Select(m => string.IsNullOrEmpty(merchantKeyOverride) ? m : m with { TbcMerchantKey = merchantKeyOverride });
        if (file.Campaigns.Count == 0) throw new InvalidOperationException("The catalog needs at least one installment campaign");
        return new InMemoryCatalog(merchants, file.Products, file.Campaigns);
    }
}
