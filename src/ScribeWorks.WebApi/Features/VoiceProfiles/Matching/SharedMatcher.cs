using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Shared;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Matching;

// A colleague who won a speaker, by the speaker's Number, with the cosine to store for it.
public record ColleagueMatch(Guid UserId, string Name, int Number, double Score);

// The owner's decision and the colleagues who won a speaker. At most one speaker per colleague and one colleague per speaker.
public record SharedDecision(OwnerDecision Owner, IReadOnlyList<ColleagueMatch> Colleagues);

// Names colleagues among a recording's speakers from their voices, next to the owner (C5 rules 1 to 3). Pure. Only speakers with
// enough speech take part in colleague matching; the owner is decided over all of them, as OwnerMatcher does.
public static class SharedMatcher
{
    // Allows for a margin of exactly 0.10 that floating point turned into 0.0999999.
    private const double TOLERANCE = 1e-9;

    // changeable holds the speaker numbers a colleague may take (null: all). Other speakers still count in the scores, so a
    // colleague whose voice is on a speaker named by hand is not put on a second one.
    public static SharedDecision Decide(
        IReadOnlyDictionary<int, ClusterVoice> voices, float[]? owner, IReadOnlyList<SharedPrint> colleagues, IReadOnlySet<int>? changeable = null)
    {
        var ownerDecision = owner == null ? new OwnerDecision(null, VoiceMatch.None, null) : OwnerMatcher.Decide(voices, owner);
        if (colleagues.Count == 0)
        {
            return new SharedDecision(ownerDecision, []);
        }

        var spoken = voices.Where(v => v.Value.SpeechMs >= MatchRules.MinSpeechMs).OrderBy(v => v.Key).ToList();
        var scores = colleagues.ToDictionary(c => c.UserId, c => spoken
            .Select(v => (Number: v.Key, Score: OwnerMatcher.ScoreOf(v.Value.Print, c.Print)))
            .Where(s => s.Score != null)
            .Select(s => (s.Number, Score: s.Score!.Value))
            .ToList());

        var wins = new List<ColleagueMatch>();
        foreach (var colleague in colleagues)
        {
            if (Won(colleague, voices, owner, colleagues, scores, changeable) is { } win)
            {
                wins.Add(win);
            }
        }

        return new SharedDecision(OwnerAfter(ownerDecision, wins, voices, owner, scores), wins);
    }

    private static ColleagueMatch? Won(
        SharedPrint colleague,
        IReadOnlyDictionary<int, ClusterVoice> voices,
        float[]? owner,
        IReadOnlyList<SharedPrint> colleagues,
        Dictionary<Guid, List<(int Number, double Score)>> scores,
        IReadOnlySet<int>? changeable)
    {
        var ranked = scores[colleague.UserId].OrderByDescending(s => s.Score).ThenBy(s => s.Number).ToList();
        if (ranked.Count == 0 || ranked[0].Score < MatchRules.SharedMatchAt || (changeable != null && !changeable.Contains(ranked[0].Number)))
        {
            return null;
        }

        var best = ranked[0];
        if (ranked.Count > 1 && best.Score - ranked[1].Score < MatchRules.Margin - TOLERANCE)
        {
            return null;
        }

        var rivals = colleagues
            .Where(c => c.UserId != colleague.UserId)
            .SelectMany(c => scores[c.UserId].Where(s => s.Number == best.Number).Select(s => s.Score))
            .ToList();
        if (owner != null && OwnerMatcher.ScoreOf(voices[best.Number].Print, owner) is { } ownerScore)
        {
            rivals.Add(ownerScore);
        }

        return rivals.Count == 0 || best.Score - rivals.Max() >= MatchRules.PersonMargin - TOLERANCE
            ? new ColleagueMatch(colleague.UserId, colleague.Name, best.Number, best.Score)
            : null;
    }

    // On the speaker the owner's rule picked: a colleague who won it keeps it and the owner gets nothing. A colleague who did not
    // win it but scores at least SharedMatchAt, and is ahead of the owner or close below, makes the owner only suggested. A colleague
    // under SharedMatchAt never affects the owner.
    private static OwnerDecision OwnerAfter(
        OwnerDecision decision, List<ColleagueMatch> wins, IReadOnlyDictionary<int, ClusterVoice> voices, float[]? owner, Dictionary<Guid, List<(int Number, double Score)>> scores)
    {
        if (decision.Number is not { } picked || owner == null)
        {
            return decision;
        }

        if (wins.Any(w => w.Number == picked))
        {
            return new OwnerDecision(null, VoiceMatch.None, null);
        }

        if (decision.Kind != VoiceMatch.Matched || OwnerMatcher.ScoreOf(voices[picked].Print, owner) is not { } ownerScore)
        {
            return decision;
        }

        var close = scores.Values
            .SelectMany(s => s.Where(x => x.Number == picked).Select(x => x.Score))
            .Any(score => score >= MatchRules.SharedMatchAt && ownerScore - score < MatchRules.PersonMargin - TOLERANCE);
        return close ? decision with { Kind = VoiceMatch.Suggested } : decision;
    }
}
