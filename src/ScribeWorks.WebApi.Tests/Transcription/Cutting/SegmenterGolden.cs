namespace ScribeWorks.WebApi.Tests.Transcription.Cutting;

public sealed record SegmenterGolden(string Name, int FromMs, IReadOnlyList<PartGolden>? Parts, string? Samples, IReadOnlyList<PhraseGolden> Phrases)
{
    public IReadOnlyList<float> Audio() => Samples is null ? GoldenAudio.Build(Parts!) : GoldenAudio.FromBase64(Samples);

    public override string ToString() => Name;
}
