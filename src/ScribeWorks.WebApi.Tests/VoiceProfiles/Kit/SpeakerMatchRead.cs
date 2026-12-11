using ScribeWorks.WebApi.Features.VoiceProfiles.Data;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Kit;

// One live speaker's voice-match state as stored.
public sealed record SpeakerMatchRead(int Number, string? Name, VoiceMatch VoiceMatch, double? VoiceScore, string? VoiceModelSha);
