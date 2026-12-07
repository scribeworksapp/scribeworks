using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;

namespace ScribeWorks.WebApi.Tests.Ai.Kit;

[TestFixture]
public class AiKitTests : AiApiFixture
{
    [Test]
    public async Task Seed_ShouldRoundTripProviderModelTaskAndCall()
    {
        var provider = await Ai.ProviderAsync(p => p.Name = "Home server", apiKey: "sk-secret-1234");
        var model = await Ai.ModelAsync(provider.Id, change: m => m.PriceInPerMillion = 0.5m);
        await Ai.TaskAsync(LlmTask.Default, new ModelRef(provider.Id, model.ModelId), new ModelRef(provider.Id, "other"));
        var call = await Ai.CallAsync(provider.Id, c => c.CostUsd = 0.0125m);

        var readProvider = await Ai.ReadProviderAsync(provider.Id);
        readProvider!.Name.ShouldBe("Home server");
        readProvider.KeyLast4.ShouldBe("1234");
        readProvider.ProtectedApiKey!.ShouldNotContain("sk-secret");
        readProvider.Status.ShouldBe(ProviderStatus.Working);
        (await Ai.ReadModelAsync(provider.Id, model.ModelId))!.PriceInPerMillion.ShouldBe(0.5m);
        var task = await Ai.ReadTaskAsync(LlmTask.Default);
        task!.ModelId.ShouldBe(AiKit.DEFAULT_MODEL_ID);
        task.FallbackModelId.ShouldBe("other");
        var readCall = await Ai.ReadCallAsync(call.Id);
        readCall!.CostUsd.ShouldBe(0.0125m);
        readCall.Task.ShouldBe(LlmTask.Summary);
        readCall.Where.ShouldBe(ModelWhere.Local);
    }
}
