using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Ai.Api;
using ScribeWorks.WebApi.Features.Ai.Contracts;

[TestFixture]
public class UsageContractTests : AiApiFixture
{
    [Test]
    public async Task Get_ShouldReturnTheGoldenShape()
    {
        var response = await Client.GetAsync("/api/settings/usage?month=2026-12");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await AiApiTestData.JsonOf(response), "ai/usage-admin.json");
    }

    [Test]
    public async Task Get_WhenMember_ShouldReturnTheMemberGoldenShape()
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("usage-member@example.test"));

        var response = await member.GetAsync("/api/settings/usage?month=2026-12");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await AiApiTestData.JsonOf(response), "ai/usage-member.json");
    }

    [Test]
    public async Task Csv_ShouldReturnTheGoldenColumns()
    {
        var response = await Client.GetAsync("/api/settings/usage.csv?month=2026-12");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        response.Content.Headers.ContentType!.MediaType.ShouldBe("text/csv");
        (await response.Content.ReadAsStringAsync()).Split('\n')[0].Trim().ShouldBe(UsageCsv.HEADER);
    }
}
