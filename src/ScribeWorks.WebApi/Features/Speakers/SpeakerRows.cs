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
        SpeakerMatchContext matches)
    {
        var linesOf = segments.Where(s => speakerOfSegment[s.Index] != null).ToLookup(s => speakerOfSegment[s.Index]!.Value);
        var effective = speakers.Values.Where(s => s.MergedIntoId == null && s.RemovedAt == null).ToList();
        var talk = effective.ToDictionary(s => s.Id, s => linesOf[s.Id].Sum(l => Math.Max(0, l.EndMs - l.StartMs)));
        var shares = Shares(effective.Select(s => talk[s.Id]).ToList());
        return effective
            .Select((s, i) => (speaker: s, share: shares[i]))
            .OrderByDescending(x => talk[x.speaker.Id])
            .ThenBy(x => x.speaker.Number)
            .Select(x => RowOf(x.speaker, x.share, talk[x.speaker.Id], linesOf[x.speaker.Id].ToList(), myName, matches))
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

    private static SpeakerRow RowOf(Speaker speaker, int share, long talkMs, IReadOnlyList<RecordingSegment> lines, string? myName, SpeakerMatchContext matches)
    {
        var mark = matches.MarkOf(speaker);
        var (unmatch, unmatchLabel) = mark == null ? (null, null) : matches.UnmatchOf(speaker);
        return new(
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
            mark,
            mark == "matched" ? matches.TipOf(speaker) : null,
            unmatch,
            unmatchLabel);
    }
}

// Who is looking at the recording and what they may know about voice matches (D9, D18). Signed holds the people, the owner included,
// whose signature for shared matching stands; AccountNames holds the owner's and every colleague's account name.
public sealed record SpeakerMatchContext(
    Guid? ViewerId,
    Guid OwnerId,
    bool SharedOn,
    IReadOnlySet<Guid> Signed,
    IReadOnlyDictionary<Guid, string> AccountNames)
{
    public const string OWN_NOTE = "Matched and \"Is this you?\" come from your voice profile. Names you give by hand are never changed.";
    public const string SHARED_OWNER_NOTE = "Matched names come from voice profiles: yours, and those of colleagues who signed for it. Names you give by hand are never changed.";
    public const string COLLEAGUES_ONLY_NOTE = "Matched names come from voice profiles. Names you give by hand are never changed.";
    public const string NAMED_NOTE = "You're named here from your voice profile.";
    public const string VIEWER_NOTE = "Matched names come from voice profiles.";

    public bool IsOwner => ViewerId == OwnerId;

    // "matched", "suggested" or null. Anyone but the owner sees a mark only on a person whose signature stands, and a person always sees their own.
    public string? MarkOf(Speaker speaker)
    {
        if (speaker.VoiceMatch == VoiceMatch.Suggested)
        {
            return IsOwner ? "suggested" : null;
        }

        if (speaker.VoiceMatch is not (VoiceMatch.Matched or VoiceMatch.Confirmed))
        {
            return null;
        }

        return IsOwner || speaker.VoiceUserId == ViewerId || Signed.Contains(speaker.VoiceUserId ?? OwnerId) ? "matched" : null;
    }

    public string TipOf(Speaker speaker)
    {
        if (speaker.VoiceUserId == null && IsOwner)
        {
            return "Recognised from your voice profile";
        }

        var first = AccountNames[speaker.VoiceUserId ?? OwnerId].Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries).FirstOrDefault() ?? string.Empty;
        return $"Recognised from {first}'s voice profile";
    }

    // Which Not-this-person action the viewer gets on a shown mark, and its words.
    public (string? Unmatch, string? Label) UnmatchOf(Speaker speaker)
    {
        if (speaker.VoiceMatch is not (VoiceMatch.Matched or VoiceMatch.Confirmed))
        {
            return (null, null);
        }

        if (IsOwner)
        {
            return speaker.VoiceUserId is { } colleague ? ("them", $"Not {AccountNames[colleague]}") : ("own", "Not me");
        }

        return speaker.VoiceUserId == ViewerId ? ("me", "Not me") : (null, null);
    }

    // The line under the speakers, from the speakers whose mark shows; null when none does.
    public string? NoteOf(IEnumerable<Speaker> speakers)
    {
        var marked = speakers.Select(s => (Speaker: s, Mark: MarkOf(s))).Where(x => x.Mark != null).ToList();
        if (marked.Count == 0)
        {
            return null;
        }

        if (!IsOwner)
        {
            return marked.Any(x => x.Speaker.VoiceUserId == ViewerId) ? NAMED_NOTE : VIEWER_NOTE;
        }

        var colleague = marked.Any(x => x.Speaker.VoiceUserId != null && x.Mark == "matched");
        var own = marked.Any(x => x.Speaker.VoiceUserId == null && x.Mark == "matched");
        var suggestion = marked.Any(x => x.Mark == "suggested");
        if (!colleague && (!SharedOn || suggestion))
        {
            return OWN_NOTE;
        }

        return colleague && own ? SHARED_OWNER_NOTE : COLLEAGUES_ONLY_NOTE;
    }
}
