using System.Buffers.Text;
using System.Security.Cryptography;
using System.Text;

namespace ScribeWorks.WebApi.Features.DeviceSessions;

// The device secrets and sign-in codes: 32 random bytes, base64url without padding, a secret prefixed swd_ so a leaked one
// is findable by secret scanners. Both are stored only as SHA-256 hex. The PKCE check is S256 (RFC 7636).
public static class DeviceSecrets
{
    public const string SECRET_PREFIX = "swd_";

    private const int RANDOM_BYTES = 32;

    public static string NewSecret() => SECRET_PREFIX + NewCode();

    public static string NewCode() => Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(RANDOM_BYTES));

    public static string Hash(string value) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(value)));

    public static bool IsDeviceSecret(string token) => token.StartsWith(SECRET_PREFIX, StringComparison.Ordinal);

    // challenge == base64url(SHA-256(ASCII(verifier))), compared in fixed time. A verifier that is not 43 to 128 unreserved
    // characters never matches, which also keeps a non-ASCII character from hashing as '?'.
    public static bool ChallengeMatches(string verifier, string challenge)
    {
        if (verifier.Length is < 43 or > 128 || !verifier.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '.' or '_' or '~'))
        {
            return false;
        }
        var computed = Encoding.ASCII.GetBytes(Base64Url.EncodeToString(SHA256.HashData(Encoding.ASCII.GetBytes(verifier))));
        return CryptographicOperations.FixedTimeEquals(computed, Encoding.ASCII.GetBytes(challenge));
    }
}
