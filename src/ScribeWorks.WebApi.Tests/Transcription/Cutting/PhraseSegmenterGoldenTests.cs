using ScribeWorks.WebApi.Features.Transcription.Cutting;

namespace ScribeWorks.WebApi.Tests.Transcription.Cutting;

public sealed record PhraseGolden(int StartMs, int EndMs, int Length, double Sum);

public sealed record SegmenterGolden(string Name, int FromMs, IReadOnlyList<PartGolden>? Parts, string? Samples, IReadOnlyList<PhraseGolden> Phrases)
{
    public IReadOnlyList<float> Audio() => Samples is null ? GoldenAudio.Build(Parts!) : GoldenAudio.FromBase64(Samples);

    public override string ToString() => Name;
}

// D5, D25: the server cuts exactly as the phone does. Every case here is the TypeScript's own output for the same audio.
// The cut points are compared to the millisecond and the samples by length and sum: C# and TypeScript agree to the sample, so the
// 1 frame (20 ms) allowance for cut points is not needed.
[TestFixture]
public class PhraseSegmenterGoldenTests
{
    private static readonly List<SegmenterGolden> _goldens = GoldenFiles.Read<List<SegmenterGolden>>("segmenter.json");

    public static IEnumerable<TestCaseData> Cases() => _goldens.Select(g => new TestCaseData(g).SetName($"Cut_{g.Name}"));

    public static IEnumerable<TestCaseData> ChunkedCases() =>
        _goldens.SelectMany(g => new[] { 1, 4000, 16000 }.Select(chunk => new TestCaseData(g, chunk).SetName($"Cut_{g.Name}_InChunksOf{chunk}")));

    [TestCaseSource(nameof(Cases))]
    public void Cut_ShouldGiveThePhonesPhrases(SegmenterGolden golden)
    {
        Cut(golden, 16000).ShouldBe(golden.Phrases);
    }

    [TestCaseSource(nameof(ChunkedCases))]
    public void Cut_ShouldNotDependOnTheChunkSize(SegmenterGolden golden, int chunk)
    {
        Cut(golden, chunk).ShouldBe(golden.Phrases);
    }

    [Test]
    public void Goldens_ShouldCoverTheCapTheMergeAndSilence()
    {
        // A guard on the goldens themselves: they hold phrases that were cut at the cap, joined and split by a pause, and a recording
        // with none.
        _goldens.Any(g => g.Phrases.Any(p => p.Length == 15 * 16000)).ShouldBeFalse("a capped phrase is cut before the cap, at its quietest point");
        _goldens.Any(g => g.Phrases.Count == 0).ShouldBeTrue();
        _goldens.Any(g => g.Phrases.Count > 3).ShouldBeTrue();
        _goldens.SelectMany(g => g.Phrases).Max(p => p.Length).ShouldBeLessThanOrEqualTo(15 * 16000);
        _goldens.Any(g => g.FromMs > 0).ShouldBeTrue();
    }

    private static List<PhraseGolden> Cut(SegmenterGolden golden, int chunk)
    {
        var phrases = new List<PhraseGolden>();
        var segmenter = new PhraseSegmenters().Create(golden.FromMs, p => phrases.Add(new PhraseGolden(p.StartMs, p.EndMs, p.Samples.Length, GoldenAudio.Sum(p.Samples))));
        var audio = golden.Audio().ToArray();
        for (var at = 0; at < audio.Length; at += chunk)
        {
            segmenter.Push(audio.AsSpan(at, Math.Min(chunk, audio.Length - at)));
        }
        segmenter.Flush();
        return phrases;
    }
}
