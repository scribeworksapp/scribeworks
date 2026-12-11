using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;

/// <summary>Signing the consent. Client is "web" or the phone's name.</summary>
public record ConsentRequest(string Version, [property: JsonRequired] bool Agreed, string SignedName, string? Locale, string Client);
