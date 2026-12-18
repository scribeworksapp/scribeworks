namespace ScribeWorks.WebApi.Tests.Transcription.Cutting;

public sealed record LevelGolden(string Name, IReadOnlyList<PartGolden> Parts, bool Raised, double RaisedSum, double RaisedFirst, double? LevelDb)
{
    public override string ToString() => Name;
}
