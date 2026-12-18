namespace ScribeWorks.WebApi.Tests.Transcription.Cutting;

public sealed record RetryGolden(
    string Name,
    IReadOnlyList<PartGolden> Parts,
    string ModelId,
    int LongWords,
    int PartWords,
    string? PartText,
    string Language,
    bool GainRaised,
    IReadOnlyList<CallGolden> Calls,
    string Text)
{
    public override string ToString() => Name;
}
