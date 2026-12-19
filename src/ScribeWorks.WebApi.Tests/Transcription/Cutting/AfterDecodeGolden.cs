namespace ScribeWorks.WebApi.Tests.Transcription.Cutting;

public sealed record AfterDecodeGolden(string Name, IReadOnlyList<OpGolden> Ops, IReadOnlyList<LineGolden> Lines)
{
    public override string ToString() => Name;
}
