using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using ControlTower.Core.Domain;

namespace ControlTower.Core.Catalog;

/// <summary>
/// Merchant-signed checkouts. SIMULATED SIGNER: the demo merchants are inside the Control Tower, so it signs on their
/// behalf with each merchant's key (HMAC-SHA256). The checks are the real ones: the signature must verify, the checkout
/// must not be expired, and the merchant's current checkout must hash to the same value as the one recorded at choice.
/// </summary>
public static class Checkout
{
    public static readonly TimeSpan Validity = TimeSpan.FromMinutes(15);

    /// <summary>The merchant's current checkout for an offer, as the merchant would sign it now.</summary>
    public static SignedCheckout Issue(Offer o, DateTimeOffset now)
    {
        var expires = now + Validity;
        var hash = HashOf(o.OfferId, o.Merchant.Id, o.Product.Price, o.Product.DeliveryFee, o.Total, o.Product.Currency, o.DeliveryDate);
        return new SignedCheckout(o.OfferId, o.Merchant.Id, o.Product.Price, o.Product.DeliveryFee, o.Total, o.Product.Currency, o.DeliveryDate,
            expires, hash, Sign(o.Merchant.SigningKey, hash, expires));
    }

    /// <summary>SHA-256 over the values that decide what the user pays and gets. Expiry is not part of it.</summary>
    public static string HashOf(string offerId, string merchantId, decimal price, decimal deliveryFee, decimal total, string currency, DateOnly delivery)
    {
        var canonical = string.Join('|', offerId, merchantId, price.ToString("0.00", CultureInfo.InvariantCulture),
            deliveryFee.ToString("0.00", CultureInfo.InvariantCulture), total.ToString("0.00", CultureInfo.InvariantCulture),
            currency.ToUpperInvariant(), delivery.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture));
        return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(canonical)));
    }

    public static string Sign(string key, string hash, DateTimeOffset expires) =>
        Convert.ToHexStringLower(HMACSHA256.HashData(Encoding.UTF8.GetBytes(key), Encoding.UTF8.GetBytes($"{hash}|{expires.ToUnixTimeSeconds()}")));

    /// <summary>True when the signature is the merchant's and the hash matches the checkout's own values.</summary>
    public static bool Verify(SignedCheckout c, Merchant m)
    {
        var expected = HashOf(c.OfferId, c.MerchantId, c.Price, c.DeliveryFee, c.Total, c.Currency, c.DeliveryDate);
        if (!CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(expected), Encoding.ASCII.GetBytes(c.Hash))) return false;
        var sig = Sign(m.SigningKey, c.Hash, c.ExpiresAt);
        return CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(sig), Encoding.ASCII.GetBytes(c.Signature));
    }
}
