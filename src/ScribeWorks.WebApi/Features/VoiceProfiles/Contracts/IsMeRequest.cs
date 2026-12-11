using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;

/// <summary>"Yes, it's me" (true) or "Not me" (false) on a speaker.</summary>
public record IsMeRequest([property: JsonRequired] bool IsMe);
