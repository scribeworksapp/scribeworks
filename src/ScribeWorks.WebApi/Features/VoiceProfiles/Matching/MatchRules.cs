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

    // For colleagues only (shared matching). A colleague's best speaker must reach this cosine to be named, and only a colleague at
    // or above it can take a Matched owner down to Suggested. Taken from a measurement on public recordings, attached to SCR-1630:
    // with 100 and with 300 prints, fewer than 1 in 100 names was wrong.
    public const double SharedMatchAt = 0.65;

    // A colleague must beat every other person's cosine on the speaker (the owner's included) by at least this much. From the same
    // measurement.
    public const double PersonMargin = 0.15;
}
