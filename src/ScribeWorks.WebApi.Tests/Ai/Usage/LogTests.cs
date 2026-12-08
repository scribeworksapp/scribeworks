using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Ai.Usage;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Tests.Ai.Kit;

namespace ScribeWorks.WebApi.Tests.Ai.Usage;

// The real log, on the real host: no AiApiFixture, which swaps the log for a spy.
[TestFixture]
public class UsageLogTests : ApiTestFixture
{
    private const string BASE_URL = "https://llm.example.test/v1";

    [Test]
    public async Task Record_WhenOpenRouter_ShouldUseReportedCost()
    {
        var run = TestRoutes.Run();

        await RecordAsync(run, Model(ProviderKind.OpenRouter, ModelWhere.Cloud, new ModelPrices(1m, 1m)), new LlmUsage(1000, 200, 0.0123m));

        var call = await ReadAsync(run);
        call.CostUsd.ShouldBe(0.0123m);
        call.CostSource.ShouldBe(CostSource.Reported);
    }

    [Test]
    public async Task Record_WhenCustomWithPrices_ShouldPriceIt()
    {
        var run = TestRoutes.Run();

        await RecordAsync(run, Model(ProviderKind.Custom, ModelWhere.Cloud, new ModelPrices(2m, 10m)), new LlmUsage(1_000_000, 100_000, null));

        var call = await ReadAsync(run);
        call.CostUsd.ShouldBe(3m);
        call.CostSource.ShouldBe(CostSource.Priced);
    }

    [Test]
    public async Task Record_WhenCustomWithoutPrices_ShouldBeUnknown()
    {
        var run = TestRoutes.Run();

        await RecordAsync(run, Model(ProviderKind.Custom, ModelWhere.Cloud, null), new LlmUsage(1000, 200, null));

        var call = await ReadAsync(run);
        call.CostUsd.ShouldBeNull();
        call.CostSource.ShouldBe(CostSource.Unknown);
    }

    [Test]
    public async Task Record_WhenLocal_ShouldBeFree()
    {
        var run = TestRoutes.Run();

        await RecordAsync(run, Model(ProviderKind.Local, ModelWhere.Local, null), new LlmUsage(1000, 200, null));

        var call = await ReadAsync(run);
        call.CostUsd.ShouldBe(0m);
        call.CostSource.ShouldBe(CostSource.Free);
    }

    [Test]
    public async Task Record_ShouldCopyTheRunAndTheModelsNames()
    {
        var recording = Guid.NewGuid();
        var person = Guid.NewGuid();
        var run = new LlmRun(Guid.NewGuid(), recording, LlmTask.Cleanup, LlmCallKind.Regenerate, person);
        var model = Model(ProviderKind.Local, ModelWhere.Local, null);

        await Factory.Services.GetRequiredService<ILlmUsageLog>()
            .RecordAsync(new LlmCallRecord(run, model, new LlmUsage(10, 5, null), true, Clock.GetUtcNow()), CancellationToken.None);

        var call = await ReadAsync(run);
        call.RecordingId.ShouldBe(recording);
        call.UserId.ShouldBe(person);
        call.Task.ShouldBe(LlmTask.Cleanup);
        call.Kind.ShouldBe(LlmCallKind.Regenerate);
        call.ProviderName.ShouldBe("Home GPU");
        call.ModelLabel.ShouldBe("Qwen 3");
        call.ProviderId.ShouldBe(model.Ref.ProviderId);
        call.ModelId.ShouldBe("qwen3:8b");
        call.Where.ShouldBe(ModelWhere.Local);
        call.ByFallback.ShouldBeTrue();
        call.At.ShouldBe(Clock.GetUtcNow());
    }

    private Task RecordAsync(LlmRun run, RoutedModel model, LlmUsage usage)
        => Factory.Services.GetRequiredService<ILlmUsageLog>().RecordAsync(new LlmCallRecord(run, model, usage, false, Clock.GetUtcNow()), CancellationToken.None);

    private async Task<LlmCall> ReadAsync(LlmRun run)
    {
        using var scope = Factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().LlmCalls.AsNoTracking().SingleAsync(c => c.RunId == run.RunId);
    }

    private static RoutedModel Model(ProviderKind kind, ModelWhere where, ModelPrices? prices)
    {
        var id = Guid.NewGuid();
        return new RoutedModel(new ModelRef(id, "qwen3:8b"), new LlmEndpoint(BASE_URL, null, "qwen3:8b", 8192, ProviderId: id), kind, where, "Home GPU", "Qwen 3", prices);
    }
}
