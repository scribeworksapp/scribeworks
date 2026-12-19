namespace ScribeWorks.WebApi.Features.Transcription.Models;

public sealed record LocalSpeechModel(
    string Id,
    string Name,
    SpeechEngineKind Engine,
    IReadOnlyList<string> Languages,
    string LanguagesLabel,
    string HfRepo,
    string Revision,
    IReadOnlyList<ModelFile> Files,
    long MinMemoryBytes)
{
    public long SizeBytes => Files.Sum(f => f.Bytes);
}
