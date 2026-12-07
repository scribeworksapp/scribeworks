using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Tests.Ai.Api;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Cleanup;
using ScribeWorks.WebApi.Tests.Summaries;

namespace ScribeWorks.WebApi.Tests.Ai.Alerts;

[TestFixture]
public class AlertsTests : AiApiFixture
{
    private const string URL = "/api/settings/ai/alerts";

    [SetUp]
    public async Task ClearAi()
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.LlmTaskSettings.ExecuteDeleteAsync();
        await db.LlmProviders.Where(p => p.Id != Guid.Empty).ExecuteUpdateAsync(s => s.SetProperty(p => p.DeletedAt, Clock.GetUtcNow()));
    }

    [Test]
    public async Task Alerts_WhenHealthy_ShouldReturnEmpty()
    {
        await Ai.ProviderAsync();

        var alerts = await AiApiTestData.JsonOf(await Client.GetAsync(URL));

        alerts!.AsArray().ShouldBeEmpty();
    }

    [Test]
    public async Task Alerts_WhenUnreachable_ShouldSaySinceAndWaitingCount()
    {
        var provider = await Ai.ProviderAsync(p =>
        {
            p.Name = "Office GPU";
            p.Status = ProviderStatus.Unreachable;
            p.StatusSince = Clock.GetUtcNow().AddMinutes(-52);
        });
        var seed = new SummarySeed(Factory.Services, Clock);
        var cleanup = new CleanupSeed(Factory.Services, Clock);
        var first = await AiApiTestData.CreateRecordingAsync(Client, "alerts-wait-1");
        var second = await AiApiTestData.CreateRecordingAsync(Client, "alerts-wait-2");
        await seed.SummaryAsync(first, new SummarySpec { State = SummaryState.Waiting });
        await WaitForAsync(first, provider.Id);
        await cleanup.TranscriptAsync(first, CleanTranscriptState.Waiting, t => t.WaitingForProviderId = provider.Id);
        await cleanup.TranscriptAsync(second, CleanTranscriptState.Waiting, t => t.WaitingForProviderId = provider.Id);

        var alert = (await AiApiTestData.JsonOf(await Client.GetAsync(URL)))!.AsArray().Single()!;

        alert["code"]!.GetValue<string>().ShouldBe("provider_unreachable");
        alert["providerId"]!.GetValue<Guid>().ShouldBe(provider.Id);
        alert["title"]!.GetValue<string>().ShouldBe("Office GPU is unreachable");
        alert["since"]!.GetValue<string>().ShouldBe("Since 02:12");
        alert["detail"]!.GetValue<string>().ShouldBe("2 recordings wait and retry every 5 minutes.");
        alert["actionLabel"]!.GetValue<string>().ShouldBe("Check the server");
    }

    [Test]
    public async Task Alerts_WhenKeyRefused_ShouldSaySo()
    {
        await Ai.ProviderAsync(p =>
        {
            p.Name = "OpenRouter";
            p.Status = ProviderStatus.KeyRefused;
            p.StatusSince = Clock.GetUtcNow().AddDays(-2);
        });

        var alert = (await AiApiTestData.JsonOf(await Client.GetAsync(URL)))!.AsArray().Single()!;

        alert["code"]!.GetValue<string>().ShouldBe("key_refused");
        alert["title"]!.GetValue<string>().ShouldBe("OpenRouter refused the server's key");
        alert["since"]!.GetValue<string>().ShouldBe("Since 31 Dec");
        alert["detail"]!.GetValue<string>().ShouldBe("Nothing is waiting right now.");
        alert["actionLabel"]!.GetValue<string>().ShouldBe("Replace key");
    }

    [Test]
    public async Task Alerts_WhenNoCredit_ShouldSaySo()
    {
        await Ai.ProviderAsync(p =>
        {
            p.Name = "OpenRouter";
            p.Status = ProviderStatus.NoCredit;
        });

        var alert = (await AiApiTestData.JsonOf(await Client.GetAsync(URL)))!.AsArray().Single()!;

        alert["code"]!.GetValue<string>().ShouldBe("no_credit");
        alert["title"]!.GetValue<string>().ShouldBe("No OpenRouter credit left");
        alert["actionLabel"]!.GetValue<string>().ShouldBe("Top up on OpenRouter");
    }

    [Test]
    public async Task Alerts_WhenModelGone_ShouldNameTheModel()
    {
        var provider = await Ai.ProviderAsync(p => p.Name = "OpenRouter");
        var gone = await Ai.ModelAsync(provider.Id, "haiku", m =>
        {
            m.Label = "Claude Haiku";
            m.GoneAt = Clock.GetUtcNow();
        });
        var spare = await Ai.ModelAsync(provider.Id, "flash", m => m.Label = "Gemini Flash");
        await Ai.TaskAsync(LlmTask.Default, new ModelRef(provider.Id, gone.ModelId), new ModelRef(provider.Id, spare.ModelId));

        var alert = (await AiApiTestData.JsonOf(await Client.GetAsync(URL)))!.AsArray().Single()!;

        alert["code"]!.GetValue<string>().ShouldBe("model_gone");
        alert["title"]!.GetValue<string>().ShouldBe("Claude Haiku is no longer on OpenRouter");
        alert["detail"]!.GetValue<string>().ShouldBe("Default now runs on its fallback, Gemini Flash.");
        alert["actionLabel"]!.GetValue<string>().ShouldBe("Pick a model");
        alert["since"]!.GetValue<string>().ShouldBe("Since 03:04");
    }

    [Test]
    public async Task Alerts_WhenMemberAndProviderBroken_ShouldReturnEmpty()
    {
        await Ai.ProviderAsync(p => p.Status = ProviderStatus.Unreachable);
        using var member = ClientFor(await TestUsers.ApprovedAsync("alerts-member@example.test"));

        var alerts = await AiApiTestData.JsonOf(await member.GetAsync(URL));

        alerts!.AsArray().ShouldBeEmpty();
    }

    private async Task WaitForAsync(Guid recordingId, Guid providerId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.Summaries.Where(s => s.RecordingId == recordingId).ExecuteUpdateAsync(s => s.SetProperty(x => x.WaitingForProviderId, providerId));
    }
}
