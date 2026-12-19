using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;

namespace ScribeWorks.WebApi.Features.Speakers;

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

    public bool IsOwner => ViewerId is { } viewer && viewer == OwnerId;

    // False for a caller without an id, even on a row with no colleague.
    private bool IsViewer(Speaker speaker) => ViewerId is { } viewer && speaker.VoiceUserId == viewer;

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

        return IsOwner || IsViewer(speaker) || Signed.Contains(speaker.VoiceUserId ?? OwnerId) ? "matched" : null;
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

        return IsViewer(speaker) ? ("me", "Not me") : (null, null);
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
            return marked.Any(x => IsViewer(x.Speaker)) ? NAMED_NOTE : VIEWER_NOTE;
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
