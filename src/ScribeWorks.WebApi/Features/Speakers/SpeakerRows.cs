using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Speakers.Contracts;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;

namespace ScribeWorks.WebApi.Features.Speakers;

// The Speakers card rows: every speaker who is not merged or removed, most talk time first.
public static class SpeakerRows
{
    private const int SHORT_MS = 20000;
    private const int TINTS = 6;

    public static IReadOnlyList<SpeakerRow> Build(
        IReadOnlyList<RecordingSegment> segments,
        IReadOnlyDictionary<int, Guid?> speakerOfSegment,
        IReadOnlyDictionary<Guid, Speaker> speakers,
        string? myName,
        bool isOwner = false)
    {
        var linesOf = segments.Where(s => speakerOfSegment[s.Index] != null).ToLookup(s => speakerOfSegment[s.Index]!.Value);
        var effective = speakers.Values.Where(s => s.MergedIntoId == null && s.RemovedAt == null).ToList();
        var talk = effective.ToDictionary(s => s.Id, s => linesOf[s.Id].Sum(l => Math.Max(0, l.EndMs - l.StartMs)));
        var shares = Shares(effective.Select(s => talk[s.Id]).ToList());
        return effective
            .Select((s, i) => (speaker: s, share: shares[i]))
            .OrderByDescending(x => talk[x.speaker.Id])
            .ThenBy(x => x.speaker.Number)
            .Select(x => RowOf(x.speaker, x.share, talk[x.speaker.Id], linesOf[x.speaker.Id].ToList(), myName, isOwner))
            .ToList();
    }

    public static string InitialsOf(Speaker speaker)
    {
        var words = (speaker.Name ?? string.Empty).Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
        return words.Length == 0 ? speaker.Number.ToString() : string.Concat(words.Take(2).Select(w => char.ToUpperInvariant(w[0])));
    }

    // Whole percentages that add up to 100 (largest remainder), or all zero when no one talked.
    public static IReadOnlyList<int> Shares(IReadOnlyList<long> talkMs)
    {
        var total = talkMs.Sum();
        if (total == 0)
        {
            return talkMs.Select(_ => 0).ToList();
        }

        var exact = talkMs.Select(t => t * 100.0 / total).ToList();
        var shares = exact.Select(e => (int)Math.Floor(e)).ToList();
        var left = 100 - shares.Sum();
        foreach (var i in Enumerable.Range(0, exact.Count).OrderByDescending(i => exact[i] - shares[i]).Take(left))
        {
            shares[i]++;
        }

        return shares;
    }

    private static SpeakerRow RowOf(Speaker speaker, int share, long talkMs, IReadOnlyList<RecordingSegment> lines, string? myName, bool isOwner)
        => new(
            speaker.Id,
            speaker.Number,
            speaker.Name,
            SpeakerLabel.Of(speaker),
            InitialsOf(speaker),
            speaker.Number <= TINTS ? speaker.Number : 0,
            myName != null && speaker.Name != null && string.Equals(speaker.Name.Trim(), myName.Trim(), StringComparison.OrdinalIgnoreCase),
            RecordingLabels.Length(talkMs),
            share,
            lines.Count,
            talkMs < SHORT_MS,
            SpeakerSamples.Of(lines),
            isOwner ? MatchOf(speaker.VoiceMatch) : null);

    // Only the recording's owner is shown a match, so people it is shared with never learn the owner has a voice profile.
    private static string? MatchOf(VoiceMatch match) => match switch
    {
        VoiceMatch.Matched or VoiceMatch.Confirmed => "matched",
        VoiceMatch.Suggested => "suggested",
        _ => null,
    };
}
