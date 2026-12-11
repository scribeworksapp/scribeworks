using ScribeWorks.WebApi.Features.VoiceProfiles.Data;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Kit;

// One person's voice state as stored: the profile (if any), pending parts, every event (oldest first), the phone copies of
// their sessions and when they were last seen.
public sealed record VoiceRead(
    VoiceProfileRead? Profile,
    IReadOnlyList<VoiceChunkRead> Chunks,
    IReadOnlyList<VoiceEvent> Events,
    IReadOnlyList<PhoneVoiceCopy> PhoneCopies,
    DateTimeOffset? LastSeenAt);
