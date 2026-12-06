using ScribeWorks.WebApi.Features.Speakers.Data;

namespace ScribeWorks.WebApi.Tests.Speakers.Kit;

// A recording's speaker state as stored: its fields, its speakers (numbered, in number order) and each line's labels.
public sealed record SpeakersRead(
    SpeakersState State,
    int Progress,
    string? Error,
    DateTimeOffset? FoundAt,
    string? Engine,
    int? Expected,
    bool KeepFixes,
    IReadOnlyList<SpeakerRead> Speakers,
    IReadOnlyList<SegmentSpeakersRead> Segments);
