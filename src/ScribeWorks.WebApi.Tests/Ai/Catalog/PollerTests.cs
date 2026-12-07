using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Tests.Ai.Kit;

namespace ScribeWorks.WebApi.Tests.Ai.Catalog;

[TestFixture]
public class PollerTests : AiApiFixture
{
    private readonly SemaphoreSlim _answered = new(0);

    private const string LOCAL_LIST = "GET /v1/models ";

    private const string OPENROUTER_LIST = "GET /api/v1/models ";

    [Test]
    public async Task Poller_ShouldRefreshLocalEvery10MinutesAndOpenRouterDaily()
    {
        // Listed by name, so within one tick OpenRouter is decided before the local server: when the local count moves, it is settled.
        await Ai.ProviderAsync(OpenRouterFirst);
        await Ai.ProviderAsync(LocalSecond);
        CatalogFixtures.RespondHealthy(Llm);
        var healthy = Llm.RespondAsync!;
        Llm.RespondAsync = async (request, ct) =>
        {
            var response = await healthy(request, ct);
            _answered.Release();
            return response;
        };

        Clock.Advance(TimeSpan.FromMinutes(10));
        await WaitForAsync(() => CountOf(LOCAL_LIST) == 1 && CountOf(OPENROUTER_LIST) == 1);

        Clock.Advance(TimeSpan.FromMinutes(10));
        await WaitForAsync(() => CountOf(LOCAL_LIST) == 2);
        CountOf(OPENROUTER_LIST).ShouldBe(1);

        Clock.Advance(TimeSpan.FromMinutes(10));
        await WaitForAsync(() => CountOf(LOCAL_LIST) == 3);
        CountOf(OPENROUTER_LIST).ShouldBe(1);

        Clock.Advance(TimeSpan.FromDays(1));
        // One tick refreshes both, OpenRouter first, so wait for the local list too: a day is one more refresh, not 144.
        await WaitForAsync(() => CountOf(OPENROUTER_LIST) == 2 && CountOf(LOCAL_LIST) >= 4);
        CountOf(LOCAL_LIST).ShouldBe(4);
    }

    private static void OpenRouterFirst(LlmProvider provider)
    {
        CatalogFixtures.AsOpenRouter(provider);
        provider.Name = "A OpenRouter";
    }

    private static void LocalSecond(LlmProvider provider)
    {
        provider.Name = "B Local";
        provider.BaseUrl = CatalogFixtures.LOCAL_URL;
    }

    private int CountOf(string request) => Llm.Requests.Count(r => r.StartsWith(request, StringComparison.Ordinal));

    // Every answered request wakes the wait, so nothing sleeps for a fixed time.
    private async Task WaitForAsync(Func<bool> condition)
    {
        while (!condition())
        {
            (await _answered.WaitAsync(TimeSpan.FromSeconds(10))).ShouldBeTrue("the poller did not refresh in time");
        }
    }
}
