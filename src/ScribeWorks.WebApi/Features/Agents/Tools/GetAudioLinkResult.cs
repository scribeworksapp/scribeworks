namespace ScribeWorks.WebApi.Features.Agents.Tools;

// get_audio_link. Link is an absolute address that needs no sign-in until ExpiresAt. FileName is what Download audio on the web
// saves the file as.
public sealed record GetAudioLinkResult(
    Guid Id,
    string Link,
    DateTimeOffset ExpiresAt,
    string ContentType,
    string FileName,
    long DurationMs,
    string DurationLabel);
