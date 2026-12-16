using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;

/// <summary>
/// Where a copy of the profile lives: Kind is "server" or "phone". Current marks the caller's own phone session. HoldsCopy is true
/// for the server row and for a phone that reports holding any version; it is what the delete count reads, never StateLabel.
/// </summary>
public record VoicePlace(
    [param: PhoneValues("server", "phone")] string Kind,
    string Name,
    bool Current,
    string StateLabel,
    bool HoldsCopy,
    string? SyncedLabel,
    string? DetailLabel = null);
