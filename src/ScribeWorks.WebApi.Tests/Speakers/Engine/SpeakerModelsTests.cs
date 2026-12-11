using ScribeWorks.WebApi.Features.Speakers.Engine;

namespace ScribeWorks.WebApi.Tests.Speakers.Engine;

[TestFixture]
public class SpeakerModelsTests
{
    [Test]
    public void EmbeddingSha_ShouldMatchSpeakerModelsSha256()
    {
        var directory = new DirectoryInfo(AppContext.BaseDirectory);
        while (directory != null && !File.Exists(Path.Combine(directory.FullName, "tools", "speaker-models.sha256")))
        {
            directory = directory.Parent;
        }

        directory.ShouldNotBeNull("src/tools/speaker-models.sha256 was not found above the test output folder");
        var pinned = File.ReadAllLines(Path.Combine(directory.FullName, "tools", "speaker-models.sha256"))
            .Select(line => line.Split("  ", 2))
            .Single(parts => parts[1].Trim() == SpeakerModels.EMBEDDING_FILE);

        SpeakerModels.EMBEDDING_SHA.ShouldBe(pinned[0]);
    }
}
