using ScribeWorks.WebApi.Features.Speakers.Contracts;
using ScribeWorks.WebApi.Features.Webhooks.Contracts;

namespace ScribeWorks.WebApi.Features.Recordings.Contracts;

/// <summary>GET /api/recordings/{id} (C2); also the PATCH response. Webhooks is the webhooks box (H5).</summary>
public record RecordingPageView(
    Guid Id,
    string Title,
    string SourceKind,
    string SourceLabel,
    string RecordedLabel,
    string UploadedLabel,
    string? CopiedLabel,
    string? TranscribedLabel,
    string LengthLabel,
    long DurationMs,
    int Words,
    string? PhoneName,
    string? Engine,
    string? Language,
    string? AudioUrl,
    string? AudioLabel,
    IReadOnlyList<SegmentView> Segments,
    SpeakersView Speakers,
    RecordingWebhooksView Webhooks);
