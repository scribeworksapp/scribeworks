using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Matching;

// Picks the owner among a recording's speakers from their voices. Pure: it compares only with the owner's print.
public static class OwnerMatcher
{
    // Allows for a margin of exactly 0.10 that floating point turned into 0.0999999.
    private const double TOLERANCE = 1e-9;

    public static OwnerDecision Decide(IReadOnlyDictionary<int, ClusterVoice> voices, float[] owner)
    {
        var scored = voices
            .Select(v => (Number: v.Key, v.Value.SpeechMs, Score: ScoreOf(v.Value.Print, owner)))
            .Where(v => v.Score != null)
            .OrderByDescending(v => v.Score)
            .ThenBy(v => v.Number)
            .ToList();
        if (scored.Count == 0)
        {
            return new OwnerDecision(null, VoiceMatch.None, null);
        }

        var best = scored[0];
        var score = best.Score!.Value;
        if (score < MatchRules.SuggestAt)
        {
            return new OwnerDecision(null, VoiceMatch.None, null);
        }

        var clearWinner = scored.Count == 1 || score - scored[1].Score!.Value >= MatchRules.Margin - TOLERANCE;
        var matched = score >= MatchRules.MatchAt && clearWinner && best.SpeechMs >= MatchRules.MinSpeechMs;
        return new OwnerDecision(best.Number, matched ? VoiceMatch.Matched : VoiceMatch.Suggested, score);
    }

    // The cosine of one speaker's voice with the owner's print, or null when the two can't be compared (another size).
    public static double? ScoreOf(float[] print, float[] owner) => print.Length == owner.Length && print.Length > 0 ? VoicePrints.Cosine(print, owner) : null;
}
