using System.Net;
using System.Net.Http.Json;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Tests.Ai.Api;
using ScribeWorks.WebApi.Tests.Ai.Kit;

namespace ScribeWorks.WebApi.Tests.Ai.Providers;

[TestFixture]
public class KeyCheckTests : AiApiFixture
{
    private const string URL = "/api/settings/ai/openrouter/check";

    [Test]
    public async Task Check_ShouldReturnCreditAndLimitLabels()
    {
        ProviderStubs.RespondKey(Llm, HttpStatusCode.OK);

        var response = await Client.PostAsJsonAsync(URL, new { apiKey = "sk-or-typed-1234" });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = (await AiApiTestData.JsonOf(response))!;
        body["works"]!.GetValue<bool>().ShouldBeTrue();
        body["creditLabel"]!.GetValue<string>().ShouldBe("$18.42 left");
        body["limitLabel"]!.GetValue<string>().ShouldBe("$25 monthly limit");
        Llm.Requests.ShouldContain("GET /api/v1/key Bearer sk-or-typed-1234");
    }

    [Test]
    public async Task Check_WhenRefused_Should400AndReportKeyRefused()
    {
        var provider = await Ai.ProviderAsync(p =>
        {
            p.Kind = ProviderKind.OpenRouter;
            p.Where = ModelWhere.Cloud;
            p.BaseUrl = "https://openrouter.ai/api/v1";
        }, "sk-or-stored-9999");
        ProviderStubs.RespondKey(Llm, HttpStatusCode.Unauthorized, """{"error":{"code":401}}""");

        var response = await Client.PostAsJsonAsync(URL, new { providerId = provider.Id });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("key_refused");
        (await Ai.ReadProviderAsync(provider.Id))!.Status.ShouldBe(ProviderStatus.KeyRefused);
        Llm.Requests.ShouldContain("GET /api/v1/key Bearer sk-or-stored-9999");
    }

    [Test]
    public async Task Check_WhenWorking_ShouldReportWorkingAndKeepLabelsOnTheProvider()
    {
        var provider = await Ai.ProviderAsync(p =>
        {
            p.Kind = ProviderKind.OpenRouter;
            p.Where = ModelWhere.Cloud;
            p.BaseUrl = "https://openrouter.ai/api/v1";
            p.Status = ProviderStatus.KeyRefused;
        }, "sk-or-stored-9999");
        ProviderStubs.RespondKey(Llm, HttpStatusCode.OK);

        var response = await Client.PostAsJsonAsync(URL, new { providerId = provider.Id });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var row = (await Ai.ReadProviderAsync(provider.Id))!;
        row.Status.ShouldBe(ProviderStatus.Working);
        row.CreditLabel.ShouldBe("$18.42 left");
    }

    [Test]
    public async Task Check_WhenOpenRouterIsDown_Should400Unreachable()
    {
        Llm.Respond = _ => throw new HttpRequestException("down");

        var response = await Client.PostAsJsonAsync(URL, new { apiKey = "sk-or-typed-1234" });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("unreachable");
    }
}
