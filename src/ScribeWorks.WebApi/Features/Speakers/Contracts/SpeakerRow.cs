using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Speakers.Contracts;

/// <summary>
/// One effective speaker of a recording (K2); merged and removed speakers are left out. Label is the name, or "Speaker N".
/// Initials are the name's initials, or the number. Tint is the number for 1 to 6 and 0 (grey) above. IsShort means under
/// 20 seconds of talk. IsYou means the name equals the signed-in person's name. Up to 3 samples. Match is "matched", "suggested" or null: whether the owner's voice profile named this speaker.
/// MatchTip says whose profile a match came from. Unmatch is "own", "them" or "me", which Not-this-person action the viewer gets,
/// null when they get none; UnmatchLabel is its words.
/// </summary>
public record SpeakerRow(
    Guid Id,
    int Number,
    string? Name,
    string Label,
    string Initials,
    int Tint,
    bool IsYou,
    string TalkLabel,
    int SharePct,
    int Lines,
    bool IsShort,
    IReadOnlyList<SpeakerSample> Samples,
    [param: PhoneValues("matched", "suggested")] string? Match = null,
    string? MatchTip = null,
    [param: PhoneValues("own", "them", "me")] string? Unmatch = null,
    string? UnmatchLabel = null);
