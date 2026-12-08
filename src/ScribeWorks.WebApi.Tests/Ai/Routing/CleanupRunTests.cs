using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Tests.Cleanup.Pipeline;

namespace ScribeWorks.WebApi.Tests.Ai.Routing;

[TestFixture]
public class CleanupRunTests : PipelineFixture
{
    [Test]
    public async Task CleanupJob_ShouldStoreOneRunIdAndTheModelName()
    {
        var id = await RecordingAsync(3);
        await Seed.TranscriptAsync(id, CleanTranscriptState.Queued);

        await RunAsync(id);

        var input = Engine.Inputs.ShouldHaveSingleItem();
        input.Run.RunId.ShouldNotBe(Guid.Empty);
        input.Run.Task.ShouldBe(LlmTask.Cleanup);
        input.Run.Kind.ShouldBe(LlmCallKind.Run);
        input.Run.RecordingId.ShouldBe(id);
        input.Route.Task.ShouldBe(LlmTask.Cleanup);
        var row = (await Seed.ReadAsync(id))!;
        row.RunId.ShouldBe(input.Run.RunId);
        row.ModelName.ShouldBe("test-model");
    }
}
