using ScribeWorks.WebApi.Tests.Ai.Kit;

namespace ScribeWorks.WebApi.Tests.Ai.Catalog;

[TestFixture]
public class PollerTests : AiApiFixture
{
    private const string LOCAL_LIST = "GET /v1/models ";

    private const string OPENROUTER_LIST = "GET /api/v1/models ";

    [Test]
    public async Task Poller_ShouldRefreshLocalEvery10MinutesAndOpenRouterDaily()
    {
        // Listed by name, so within one tick OpenRouter is decided before the local server: when the local count moves, it is settled.
        await Ai.ProviderAsync(p => { p.Name = "A OpenRouter"; p.Kind = ProviderKind.OpenRouter; p.Where = ModelWhere.Cloud; p.BaseUrl = CatalogFixtures.OPENROUTER_URL; });
        await Ai.ProviderAsync(p => { p.Name = "B Local"; p.BaseUrl = CatalogFixtures.LOCAL_URL; });
        CatalogFixtures.RespondHealthy(Llm);

        Clock.Advance(TimeSpan.FromMinutes(10));
        await WaitForAsync(() => CountOf(LOCAL_LIST) == 1 && CountOf(OPENROUTER_LIST) == 1);

        Clock.Advance(TimeSpan.FromMinutes(10));
        await WaitForAsync(() => CountOf(LOCAL_LIST) == 2);
        CountOf(OPENROUTER_LIST).ShouldBe(1);

        Clock.Advance(TimeSpan.FromMinutes(10));
        await WaitForAsync(() => CountOf(LOCAL_LIST) == 3);
        CountOf(OPENROUTER_LIST).ShouldBe(1);

        Clock.Advance(TimeSpan.FromDays(1));
        await WaitForAsync(() => CountOf(OPENROUTER_LIST) == 2);
        CountOf(LOCAL_LIST).ShouldBe(4);
    }

    private int CountOf(string request) => Llm.Requests.Count(r => r.StartsWith(request, StringComparison.Ordinal));

    private static async Task WaitForAsync(Func<bool> condition)
    {
        var deadline = DateTime.UtcNow.AddSeconds(10);
        while (!condition())
        {
            DateTime.UtcNow.ShouldBeLessThan(deadline, "the poller did not refresh in time");
            await Task.Delay(20);
        }
    }
}
