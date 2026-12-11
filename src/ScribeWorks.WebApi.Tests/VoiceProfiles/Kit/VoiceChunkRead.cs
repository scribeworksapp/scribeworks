namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Kit;

// A pending enrolment part with its print unprotected; Print is null when the stored bytes can't be read.
public sealed record VoiceChunkRead(Guid Id, Guid ConsentId, int Step, float[]? Print, int SpeechMs, DateTimeOffset CreatedAt);
