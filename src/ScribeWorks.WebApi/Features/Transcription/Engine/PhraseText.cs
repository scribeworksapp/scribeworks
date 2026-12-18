namespace ScribeWorks.WebApi.Features.Transcription.Engine;

// What a model heard in one phrase.
public sealed record PhraseText(string Text, string? Language);
