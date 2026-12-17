using System.Security.Cryptography;
using Microsoft.AspNetCore.WebUtilities;

namespace ScribeWorks.AppCompat.Journeys;

// The review account every started server gets (SCRIBEWORKS_TEST_USER_*), with a password made for this run only.
public sealed record TestAccount(string Email, string Password)
{
    public static TestAccount Random() => new("journey@appcompat.example", WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(24)));

    public IReadOnlyDictionary<string, string> Environment => new Dictionary<string, string>
    {
        ["SCRIBEWORKS_TEST_USER_EMAIL"] = Email,
        ["SCRIBEWORKS_TEST_USER_PASSWORD"] = Password,
    };
}
