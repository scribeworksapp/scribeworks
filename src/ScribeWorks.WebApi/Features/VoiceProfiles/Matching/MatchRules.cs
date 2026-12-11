namespace ScribeWorks.WebApi.Features.VoiceProfiles.Matching;

// The numbers that decide whether a speaker is the owner. They are start values, to be tuned later on real recordings.
public static class MatchRules
{
    // The best speaker's cosine with the owner's print must reach this to be Matched.
    public const double MatchAt = 0.50;

    // And it must beat the next speaker's cosine by at least this much.
    public const double Margin = 0.10;

    // From this cosine a speaker is only suggested ("Is this you?").
    public const double SuggestAt = 0.35;

    // A speaker with less usable speech than this is suggested at most, however well the voice fits.
    public const int MinSpeechMs = 4000;
}
