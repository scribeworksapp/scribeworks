using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;

public record CreateProfileRequest([property: JsonRequired] Guid ConsentId);
