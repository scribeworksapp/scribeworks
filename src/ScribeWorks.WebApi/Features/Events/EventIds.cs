using System.Security.Cryptography;

namespace ScribeWorks.WebApi.Features.Events;

// Event ids (contract H0): "evt_" + 17 Crockford base32 characters. The first 10 are the milliseconds since the Unix epoch
// and the last 7 are random, so ids sort by the time they were made, as strings.
public static class EventIds
{
    public const string PREFIX = "evt_";

    private const string ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
    private const int TIME_CHARS = 10;
    private const int RANDOM_CHARS = 7;

    public static string New(DateTimeOffset at)
    {
        var chars = new char[TIME_CHARS + RANDOM_CHARS];
        var millis = at.ToUnixTimeMilliseconds();
        for (var i = TIME_CHARS - 1; i >= 0; i--)
        {
            chars[i] = ALPHABET[(int)(millis & 31)];
            millis >>= 5;
        }
        for (var i = TIME_CHARS; i < chars.Length; i++)
        {
            chars[i] = ALPHABET[RandomNumberGenerator.GetInt32(ALPHABET.Length)];
        }
        return PREFIX + new string(chars);
    }
}
