using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.WebUtilities;

namespace ScribeWorks.WebApi.Features.Accounts.Invites;

// Invite tokens (C2, D13): 32 random bytes as base64url (43 characters). Only the SHA-256 is stored, so a token can be shown
// once, at creation or re-issue, and never again.
public static partial class InviteTokens
{
    public static string New() => WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32));

    // Lowercase hex of the SHA-256 of the token's UTF-8 bytes.
    public static string Hash(string token) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(token)));

    // True for exactly 43 characters of [A-Za-z0-9_-]; anything else is never looked up.
    public static bool IsWellFormed(string? token) => token is { Length: 43 } && WellFormed().IsMatch(token);

    [GeneratedRegex("^[A-Za-z0-9_-]{43}$")]
    private static partial Regex WellFormed();
}
