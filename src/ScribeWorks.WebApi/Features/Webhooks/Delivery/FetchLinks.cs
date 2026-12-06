using System.Globalization;
using Agoda.IoC.Core;
using Microsoft.AspNetCore.DataProtection;

namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// Makes and reads the 24-hour links a receiver fetches a transcript or audio from (contract H6, D1). A token is the kind, the
// recording id and the expiry, sealed with Data Protection. The expiry is checked against the injected clock: a time-limited
// protector reads the system clock, which a test can't move.
public interface IFetchLinks
{
    FetchLink Issue(string kind, Guid recordingId);

    // Null for a token that is tampered with, made for another purpose, or past its expiry. It never says which.
    FetchTarget? Read(string token);
}

[RegisterSingleton(For = typeof(IFetchLinks))]
public sealed class FetchLinks(IDataProtectionProvider protection, TimeProvider clock) : IFetchLinks
{
    public const string TRANSCRIPT = "transcript";

    public const string AUDIO = "audio";

    private const string PURPOSE = "webhook-fetch";

    private const char SEPARATOR = '|';

    private static readonly TimeSpan LIFETIME = TimeSpan.FromHours(24);

    private IDataProtector Protector => protection.CreateProtector(PURPOSE);

    public FetchLink Issue(string kind, Guid recordingId)
    {
        var expiresAt = DateTimeOffset.FromUnixTimeSeconds((clock.GetUtcNow() + LIFETIME).ToUnixTimeSeconds());
        var plain = string.Join(SEPARATOR, kind, recordingId.ToString("D"), expiresAt.ToUnixTimeSeconds().ToString(CultureInfo.InvariantCulture));
        return new FetchLink(Protector.Protect(plain), expiresAt);
    }

    public FetchTarget? Read(string token)
    {
        string plain;
        try
        {
            plain = Protector.Unprotect(token);
        }
        catch (System.Security.Cryptography.CryptographicException)
        {
            return null;
        }

        var parts = plain.Split(SEPARATOR);
        if (parts.Length != 3
            || parts[0] is not (TRANSCRIPT or AUDIO)
            || !Guid.TryParse(parts[1], out var recordingId)
            || !long.TryParse(parts[2], NumberStyles.None, CultureInfo.InvariantCulture, out var expiry))
        {
            return null;
        }

        return clock.GetUtcNow().ToUnixTimeSeconds() > expiry ? null : new FetchTarget(parts[0], recordingId);
    }
}
