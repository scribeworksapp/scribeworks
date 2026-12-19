namespace ScribeWorks.WebApi.Features.Transcription.Contracts;

/// <summary>GET /api/settings/transcription (K6). Shown is false while the admin switch is off or nothing is offered (OffLabel says why).</summary>
public record TranscriptionOptionsView(
    bool Shown,
    string? OffLabel,
    string ServerHost,
    string? DefaultRef,
    IReadOnlyList<SpeechModelOptionView> Models);
