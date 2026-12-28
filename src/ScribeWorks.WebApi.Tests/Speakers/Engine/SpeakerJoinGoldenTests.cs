using System.Text.Json;
using System.Text.Json.Serialization;
using ScribeWorks.WebApi.Features.Speakers.Engine;

namespace ScribeWorks.WebApi.Tests.Speakers.Engine;

// Runs every case of src/contracts/speakers/join-golden.json, the file the phone's speakerJoin.ts is pinned to as well.
[TestFixture]
public class SpeakerJoinGoldenTests
{
    private static readonly JsonSerializerOptions json = new() { PropertyNameCaseInsensitive = true };

    public static IEnumerable<TestCaseData> AllCases()
    {
        var golden = JsonSerializer.Deserialize<Golden>(File.ReadAllText(GoldenPath()), json)!;
        foreach (var goldenCase in golden.Cases)
        {
            yield return new TestCaseData(goldenCase).SetName($"Join_{goldenCase.Name.Replace(' ', '_')}");
        }
    }

    [TestCaseSource(nameof(AllCases))]
    public void Join_GoldenCase_ShouldGiveTheExpectedTurns(GoldenCase goldenCase)
    {
        var windows = goldenCase.Windows
            .Select(window => new SpeakerJoin.WindowResult(
                window.Index,
                window.Turns.Select(turn => new SpeakerJoin.WindowTurn(turn.StartMs, turn.EndMs, turn.Local)).ToList(),
                window.Speakers.Select(speaker => new SpeakerJoin.WindowSpeaker(speaker.Local, speaker.Centroid, speaker.SpeechMs)).ToList()))
            .ToList();
        var options = new SpeakerJoin.JoinOptions(
            goldenCase.Options.Threshold, goldenCase.Options.NumClusters, goldenCase.Options.MinShare, goldenCase.Options.MinSeconds,
            goldenCase.Options.ApartSeconds, goldenCase.Options.ApartThreshold);

        var result = SpeakerJoin.Join(windows, options);

        result.Count.ShouldBe(goldenCase.Expected.Count);
        result.Turns.Select(turn => (turn.StartMs, turn.EndMs, turn.Speaker))
            .ShouldBe(goldenCase.Expected.Turns.Select(turn => (turn.StartMs, turn.EndMs, turn.Speaker)));
        result.SpeakerOf.Select(pair => ($"{pair.Key.Window}:{pair.Key.Local}", pair.Value)).OrderBy(pair => pair.Item1, StringComparer.Ordinal)
            .ShouldBe(goldenCase.Expected.SpeakerOf.Select(pair => (pair.Key, pair.Value)).OrderBy(pair => pair.Key, StringComparer.Ordinal));
    }

    [Test]
    public void Golden_ShouldHaveEveryCase()
    {
        var golden = JsonSerializer.Deserialize<Golden>(File.ReadAllText(GoldenPath()), json)!;

        golden.Cases.ShouldNotBeEmpty();
    }

    private static string GoldenPath()
    {
        var directory = new DirectoryInfo(AppContext.BaseDirectory);
        while (directory != null && !File.Exists(Path.Combine(directory.FullName, "contracts", "speakers", "join-golden.json")))
        {
            directory = directory.Parent;
        }

        directory.ShouldNotBeNull("src/contracts/speakers/join-golden.json was not found above the test output folder");
        return Path.Combine(directory.FullName, "contracts", "speakers", "join-golden.json");
    }

    public record Golden(List<GoldenCase> Cases);

    public record GoldenCase(string Name, GoldenOptions Options, List<GoldenWindow> Windows, GoldenExpected Expected)
    {
        public override string ToString() => Name;
    }

    public record GoldenOptions(
        double Threshold, int? NumClusters, double MinShare, double MinSeconds,
        [property: JsonRequired] double ApartSeconds, [property: JsonRequired] double ApartThreshold);

    public record GoldenWindow(int Index, List<GoldenTurn> Turns, List<GoldenSpeaker> Speakers);

    public record GoldenTurn(int StartMs, int EndMs, int Local);

    public record GoldenSpeaker(int Local, double[]? Centroid, int SpeechMs);

    public record GoldenExpected(int Count, List<GoldenExpectedTurn> Turns, Dictionary<string, int> SpeakerOf);

    public record GoldenExpectedTurn(int StartMs, int EndMs, int Speaker);
}
