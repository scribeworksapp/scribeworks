using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;

/// <summary>Signing for shared matching with a profile already made (W6). LivesOutside is the residence tick. Client is "web" or the phone's name.</summary>
public record SharedConsentRequest(
    string Version,
    [property: JsonRequired] bool Agreed,
    [property: JsonRequired] bool LivesOutside,
    string SignedName,
    string? Locale,
    string Client);
