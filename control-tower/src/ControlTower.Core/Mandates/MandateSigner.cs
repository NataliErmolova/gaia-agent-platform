using System.Security.Cryptography;
using System.Text;
using ControlTower.Core.Domain;
using ControlTower.Core.Storage;

namespace ControlTower.Core.Mandates;

/// <summary>
/// Signs and verifies mandates with ECDSA P-256 / SHA-256 (ES256) over the canonical JSON of the terms.
/// In production the private key lives on the user's device (e.g. the TBC app) and only the public key reaches us;
/// <see cref="CreateDevKey"/> exists so a local setup can issue mandates. Full AP2 SD-JWT mandates are on the roadmap.
/// </summary>
public static class MandateSigner
{
    public static ECDsa CreateDevKey() => ECDsa.Create(ECCurve.NamedCurves.nistP256);

    public static Mandate Sign(string id, MandateTerms terms, ECDsa key, DateTimeOffset now)
    {
        var payload = Encoding.UTF8.GetBytes(Json.Serialize(terms));
        var sig = Convert.ToBase64String(key.SignData(payload, HashAlgorithmName.SHA256));
        return new Mandate(id, terms, sig, key.ExportSubjectPublicKeyInfoPem(), now);
    }

    public static bool Verify(Mandate m)
    {
        try
        {
            using var key = ECDsa.Create();
            key.ImportFromPem(m.PublicKeyPem);
            return key.VerifyData(Encoding.UTF8.GetBytes(Json.Serialize(m.Terms)), Convert.FromBase64String(m.Signature), HashAlgorithmName.SHA256);
        }
        catch (Exception e) when (e is CryptographicException or FormatException or ArgumentException)
        {
            return false;
        }
    }
}
