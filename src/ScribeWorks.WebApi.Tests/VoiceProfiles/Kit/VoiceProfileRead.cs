namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Kit;

// A stored profile with its print unprotected; Print is null when the stored bytes can't be read.
public sealed record VoiceProfileRead(
    Guid Id,
    string ModelSha,
    int Dim,
    float[]? Print,
    int SpeechMs,
    Guid ConsentId,
    string ConsentVersion,
    DateTimeOffset CreatedAt);
