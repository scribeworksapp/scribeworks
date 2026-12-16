namespace ScribeWorks.WebApi.Features.Corrections.Contracts;

/// <summary>
/// GET and PUT /api/settings/improve-transcription (C2). Shown is false when an admin switched Help improve transcription off for the
/// server (W18): every reader then hides it. CanJoin is true once one of the person's recordings has its audio on the server (D22);
/// NeedsAudioLabel says what is missing when it is not. SinceLabel is set while the person has joined ("On since 13 Dec 2026").
/// </summary>
public record ImproveTranscriptionView(bool Shown, bool Joined, string? SinceLabel, bool CanJoin, string? NeedsAudioLabel);
