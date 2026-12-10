using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Matching;

// Picks the owner among a recording's speakers from their voices. Pure: it compares only with the owner's print.
public static class OwnerMatcher
{
    public static OwnerDecision Decide(IReadOnlyDictionary<int, ClusterVoice> voices, float[] owner)
    {
        // Stub, to be replaced: compare each voice with the owner's print under MatchRules.
        return new OwnerDecision(null, VoiceMatch.None, null);
    }
}
