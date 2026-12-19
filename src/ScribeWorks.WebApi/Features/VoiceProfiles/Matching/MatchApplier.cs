using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Matching;

// The one rule for writing a match onto a recording's speakers. A server run, a phone's hint and the check when audio arrives
// all use it. It changes voice columns and a name a match gave, nothing else, and raises no event (D30).
public static class MatchApplier
{
    // The speaker the owner's voice was found in, how sure, and the score to store for it.
    public sealed record Target(int Number, VoiceMatch Kind, double Score);

    // True when a colleague's match may take this speaker (C5 rule 4): not one the owner confirmed or declined, not one whose name
    // a person gave, and not a match kept because that person can't be matched any more. matchable is who can be matched here.
    public static bool MayBeTaken(Speaker speaker, IReadOnlySet<Guid> matchable)
        => speaker.VoiceMatch is not (VoiceMatch.Confirmed or VoiceMatch.Declined)
            && !IsRetained(speaker, matchable)
            && (string.IsNullOrWhiteSpace(speaker.Name) || speaker.VoiceMatch == VoiceMatch.Matched);

    // A colleague's match whose person can't be matched here any more (they stopped, or the switch is off). It stays as it is.
    public static bool IsRetained(Speaker speaker, IReadOnlySet<Guid> matchable) => speaker.VoiceUserId is { } person && !matchable.Contains(person);

    // Writes the colleagues' matches onto the speakers it is given, apart from the retained ones: a speaker a colleague won takes
    // their name; an earlier match of a person who can still be matched and was not found again is cleared with its name.
    // It never reads or changes the owner's own matches.
    public static void ApplyColleagues(IReadOnlyCollection<Speaker> live, IReadOnlyList<ColleagueMatch> matches, IReadOnlySet<Guid> matchable, string? modelSha)
    {
        foreach (var speaker in live.Where(s => !IsRetained(s, matchable)))
        {
            var won = matches.FirstOrDefault(m => m.Number == speaker.Number);
            if (won != null && MayBeTaken(speaker, matchable))
            {
                speaker.Name = won.Name;
                speaker.VoiceMatch = VoiceMatch.Matched;
                speaker.VoiceScore = won.Score;
                speaker.VoiceModelSha = modelSha;
                speaker.VoiceUserId = won.UserId;
            }
            else if (won == null && speaker.VoiceUserId != null)
            {
                DropMatchName(speaker, string.Empty);
                speaker.ClearVoice();
            }
        }
    }

    // live is the recording's speakers that are not merged or removed. A null target means nobody was found: every earlier
    // Matched or Suggested speaker is cleared. Confirmed and Declined speakers are never changed by a run or a hint (D23).
    public static void Apply(IReadOnlyCollection<Speaker> live, Target? target, string ownerName, string? modelSha)
    {
        var confirmedExists = live.Any(s => s.VoiceMatch == VoiceMatch.Confirmed);
        foreach (var speaker in live)
        {
            if (target != null && speaker.Number == target.Number)
            {
                MarkTarget(speaker, target, ownerName, modelSha, confirmedExists);
            }
            else
            {
                Clear(speaker, ownerName);
            }
        }
    }

    private static void MarkTarget(Speaker speaker, Target target, string ownerName, string? modelSha, bool confirmedExists)
    {
        if (speaker.VoiceMatch is VoiceMatch.Confirmed or VoiceMatch.Declined)
        {
            return;
        }

        // A name the person gave by hand is never matched or suggested (D23, D30).
        if (!string.IsNullOrWhiteSpace(speaker.Name) && speaker.VoiceMatch != VoiceMatch.Matched)
        {
            return;
        }

        // The owner takes the row over from a colleague: their match and the name it gave go.
        if (speaker.VoiceUserId != null)
        {
            DropMatchName(speaker, ownerName);
            speaker.VoiceUserId = null;
        }

        var kind = target.Kind;
        var mayBeMatched = !confirmedExists && (string.IsNullOrWhiteSpace(speaker.Name) || speaker.VoiceMatch == VoiceMatch.Matched);
        if (kind == VoiceMatch.Matched && !mayBeMatched)
        {
            kind = VoiceMatch.Suggested;
        }

        if (kind == VoiceMatch.Matched)
        {
            if (string.IsNullOrWhiteSpace(speaker.Name))
            {
                speaker.Name = ownerName;
            }
        }
        else if (speaker.VoiceMatch == VoiceMatch.Matched)
        {
            DropMatchName(speaker, ownerName);
        }

        speaker.VoiceMatch = kind;
        speaker.VoiceScore = target.Score;
        speaker.VoiceModelSha = modelSha;
    }

    private static void Clear(Speaker speaker, string ownerName)
    {
        if (speaker.VoiceMatch is not (VoiceMatch.Matched or VoiceMatch.Suggested))
        {
            return;
        }

        if (speaker.VoiceMatch == VoiceMatch.Matched)
        {
            DropMatchName(speaker, ownerName);
        }

        speaker.ClearVoice();
    }

    // A match gave the owner's name, or a colleague's; it goes with the match. A name that is anything else stays.
    private static void DropMatchName(Speaker speaker, string ownerName)
    {
        if (speaker.VoiceUserId != null || string.Equals(speaker.Name, ownerName, StringComparison.Ordinal))
        {
            speaker.Name = null;
        }
    }
}
