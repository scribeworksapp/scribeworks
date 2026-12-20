using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;

/// <summary>Signing the consent. Client is "web" or the phone's name. Shared is the second signature, set when the person also picks Everyone's recordings.</summary>
public record ConsentRequest(
    string Version,
    [property: JsonRequired] bool Agreed,
    string SignedName,
    string? Locale,
    string Client,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] SharedConsentPart? Shared = null);
