namespace ScribeWorks.WebApi.Features.VoiceProfiles.Data;

// How a speaker in a recording relates to the owner's voice profile. Stored by name on the speaker; None is the default.
public enum VoiceMatch
{
    None,
    Matched,
    Suggested,
    Confirmed,
    Declined,
}
