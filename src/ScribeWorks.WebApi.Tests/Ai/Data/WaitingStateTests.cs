using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Tests.Cleanup;

namespace ScribeWorks.WebApi.Tests.Ai.Data;

// D16: a task whose provider is down shows "Waiting for the AI model" on the summary card and the clean-up view.
[TestFixture]
public class WaitingStateTests : CleanupFixture
{
    protected override bool RunsCleanupWorker => false;

    [Test]
    public async Task SummaryView_WhenWaiting_ShouldSayWaitingForTheAiModel()
    {
        var id = await UploadWithoutModelAsync();
        await new Summaries.SummarySeed(Factory.Services, Clock).SummaryAsync(id, new Summaries.SummarySpec { State = SummaryState.Waiting });

        var summary = (await RecordingOf(id))["summary"]!;

        summary["state"]!.GetValue<string>().ShouldBe("waiting");
        summary["stateLabel"]!.GetValue<string>().ShouldBe("Waiting for the AI model");
        summary["pollAfterMs"].ShouldNotBeNull();
    }

    [Test]
    public async Task CleanupView_WhenWaiting_ShouldSayWaitingForTheAiModel()
    {
        var id = await UploadWithoutModelAsync();
        await Seed.TranscriptAsync(id, CleanTranscriptState.Waiting);

        var cleanup = (await RecordingOf(id))["cleanup"]!;

        cleanup["state"]!.GetValue<string>().ShouldBe("waiting");
        cleanup["pillLabel"]!.GetValue<string>().ShouldBe("Waiting for the AI model");
        cleanup["banner"]!["title"]!.GetValue<string>().ShouldBe("Waiting for the AI model");
    }

    // An upload only queues work when a model is set, so upload without one and seed the row the test needs.
    private async Task<Guid> UploadWithoutModelAsync()
    {
        var endpoint = Settings.Setup.Endpoint;
        Settings.Setup = Settings.Setup with { Endpoint = null };
        var id = await UploadAsync();
        Settings.Setup = Settings.Setup with { Endpoint = endpoint };
        return id;
    }

    private async Task<JsonNode> RecordingOf(Guid id)
        => (await (await Client.GetAsync($"/api/recordings/{id}")).Content.ReadFromJsonAsync<JsonNode>())!;
}
