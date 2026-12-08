using System.Security.Cryptography;
using System.Text;
using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Infrastructure.Identity.Password;

// The app-store review account: one person who signs in with an email and password instead of Google, from
// SCRIBEWORKS_TEST_USER_EMAIL and SCRIBEWORKS_TEST_USER_PASSWORD, read when first resolved (after every configuration
// source, test overrides included). On only when both are set; with one of them set, a warning names the other and
// password sign-in stays off. Nothing about the account is in the code or the database schema, and neither value is
// ever logged. A class, not a record, so a stray ToString can't print them.
[RegisterSingleton]
public sealed class TestAccountSettings
{
    public const string EMAIL_KEY = "SCRIBEWORKS_TEST_USER_EMAIL";

    public const string PASSWORD_KEY = "SCRIBEWORKS_TEST_USER_PASSWORD";

    private readonly byte[]? _emailHash;
    private readonly byte[]? _passwordHash;

    public TestAccountSettings(IConfiguration configuration, ILogger<TestAccountSettings> logger)
    {
        var email = configuration[EMAIL_KEY]?.Trim() is { Length: > 0 } trimmed ? Normalise(trimmed) : null;
        var password = configuration[PASSWORD_KEY] is { Length: > 0 } value ? value : null;
        if ((email == null) != (password == null))
        {
            logger.LogWarning(
                "Password sign-in is off: {Set} is set but {Missing} is not. Set both to turn on the review account.",
                email == null ? PASSWORD_KEY : EMAIL_KEY,
                email == null ? EMAIL_KEY : PASSWORD_KEY);
            return;
        }
        Email = email;
        _emailHash = email == null ? null : Hash(email);
        _passwordHash = password == null ? null : Hash(password);
    }

    // The account's email, trimmed and lower-cased as IUserAccounts stores it. Null while the account is off.
    public string? Email { get; }

    public bool IsConfigured => Email != null;

    // True only when the account is on and both match: the email after the same trim and lower-casing, the password
    // exactly. Each side is hashed with SHA-256 before a fixed-time compare, so neither the time taken nor its length
    // says how much of a guess was right.
    public bool Matches(string? email, string? password)
    {
        if (_emailHash == null || _passwordHash == null)
        {
            return false;
        }
        var emailMatches = CryptographicOperations.FixedTimeEquals(Hash(Normalise(email ?? "")), _emailHash);
        var passwordMatches = CryptographicOperations.FixedTimeEquals(Hash(password ?? ""), _passwordHash);
        return emailMatches && passwordMatches;
    }

    private static string Normalise(string email) => email.Trim().ToLowerInvariant();

    private static byte[] Hash(string value) => SHA256.HashData(Encoding.UTF8.GetBytes(value));
}
