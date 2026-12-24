using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;

/// <summary>The second signature in a consent for a new profile (W5): the shared-matching version, its tick and the residence tick.</summary>
public record SharedConsentPart(string Version, [property: JsonRequired] bool Agreed, [property: JsonRequired] bool LivesOutside);
