using ScribeWorks.WebApi.Features.Transcription.Cutting;

namespace ScribeWorks.WebApi.Tests.Transcription.Cutting;

// The after-decode step: noise lines are dropped and the rest are joined, as the phone does. Every case is the TypeScript's output.
[TestFixture]
public class AfterDecodeGoldenTests
{
    private static readonly List<AfterDecodeGolden> _goldens = GoldenFiles.Read<List<AfterDecodeGolden>>("afterDecode.json");

    public static IEnumerable<TestCaseData> Cases() => _goldens.Select(g => new TestCaseData(g).SetName($"AfterDecode_{g.Name}"));

    [TestCaseSource(nameof(Cases))]
    public void AfterDecode_ShouldGiveThePhonesLines(AfterDecodeGolden golden)
    {
        var lines = new List<LineGolden>();
        var after = new AfterDecodes().Create(l => lines.Add(new LineGolden(l.StartMs, l.EndMs, l.Text, l.Language)));
        foreach (var op in golden.Ops)
        {
            if (op.Op == "flush")
            {
                after.Flush();
            }
            else
            {
                after.Push(new DecodedLine(new SegmentLine(op.StartMs, op.EndMs, op.Text!, op.Language), op.LevelDb));
            }
        }
        after.Flush();
        lines.ShouldBe(golden.Lines);
    }
}
