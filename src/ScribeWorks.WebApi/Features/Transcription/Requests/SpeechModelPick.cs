namespace ScribeWorks.WebApi.Features.Transcription.Requests;

// The model a server run will use, and why it is not the one asked for.
public record SpeechModelPick(string Ref, string? Note);
