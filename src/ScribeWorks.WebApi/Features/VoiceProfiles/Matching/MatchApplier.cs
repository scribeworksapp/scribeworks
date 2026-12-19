using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Matching;

// The one rule for writing a match onto a recording's speakers. A server run, a phone's hint and the check when audio arrives
// all use it. It changes voice columns and a name a match gave, nothing else, and raises no event (D30).
public static class MatchApplier
{
    // The speaker the owner's voice was found in, how sure, and the score to store for it.
    public sealed record Target(int Number, VoiceMatch Kind, double Score);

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
