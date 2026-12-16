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

    // A one-hour audio link for an agent (SCR-1540). It is sealed for its own purpose, so a webhook token never reads as an
    // agent link and an agent token never reads as a webhook link.
    FetchLink IssueForAgent(Guid recordingId);

    // Null for a token that is tampered with, made for another purpose, or past its expiry. It never says which. Target.ForAgent
    // says which kind of link it was.
    FetchTarget? Read(string token);
}

[RegisterSingleton(For = typeof(IFetchLinks))]
public sealed class FetchLinks(IDataProtectionProvider protection, TimeProvider clock) : IFetchLinks
{
    public const string TRANSCRIPT = "transcript";

    public const string AUDIO = "audio";

    private const string PURPOSE = "webhook-fetch";

    private const string AGENT_PURPOSE = "agent-fetch";

    private const char SEPARATOR = '|';

    private static readonly TimeSpan LIFETIME = TimeSpan.FromHours(24);

    private static readonly TimeSpan AGENT_LIFETIME = TimeSpan.FromHours(1);

    public FetchLink Issue(string kind, Guid recordingId) => Seal(PURPOSE, kind, recordingId, LIFETIME);

    public FetchLink IssueForAgent(Guid recordingId) => Seal(AGENT_PURPOSE, AUDIO, recordingId, AGENT_LIFETIME);

    public FetchTarget? Read(string token)
    {
        if (Open(PURPOSE, token, forAgent: false) is { } webhook)
        {
            return webhook;
        }

        return Open(AGENT_PURPOSE, token, forAgent: true) is { Kind: AUDIO } agent ? agent : null;
    }

    private FetchLink Seal(string purpose, string kind, Guid recordingId, TimeSpan lifetime)
    {
        var expiresAt = DateTimeOffset.FromUnixTimeSeconds((clock.GetUtcNow() + lifetime).ToUnixTimeSeconds());
        var plain = string.Join(SEPARATOR, kind, recordingId.ToString("D"), expiresAt.ToUnixTimeSeconds().ToString(CultureInfo.InvariantCulture));
        return new FetchLink(protection.CreateProtector(purpose).Protect(plain), expiresAt);
    }

    private FetchTarget? Open(string purpose, string token, bool forAgent)
    {
        string plain;
        try
        {
            plain = protection.CreateProtector(purpose).Unprotect(token);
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

        return clock.GetUtcNow().ToUnixTimeSeconds() > expiry ? null : new FetchTarget(parts[0], recordingId, forAgent);
    }
}
