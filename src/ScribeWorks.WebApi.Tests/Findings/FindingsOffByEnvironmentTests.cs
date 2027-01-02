using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Findings;

namespace ScribeWorks.WebApi.Tests.Findings;

[TestFixture]
public class FindingsOffByEnvironmentTests : ApiTestFixture
{
    protected override Dictionary<string, string?> ExtraConfig => new(base.ExtraConfig) { [FindingsSettings.ENABLED_KEY] = "false" };

    [Test]
    public async Task Set_WhenTheEnvironmentTurnsItOff_ShouldStayOffAndSayWhy()
    {
        var page = (await (await Client.PutAsJsonAsync("/api/admin/findings", new { enabled = true })).Content.ReadFromJsonAsync<JsonNode>())!;
        var view = (await Client.GetFromJsonAsync<JsonNode>("/api/findings"))!;

        page["enabled"]!.GetValue<bool>().ShouldBeFalse();
        page["offByEnvironment"]!.GetValue<bool>().ShouldBeTrue();
        view["start"].ShouldBeNull();
        view["tellAdmin"]!.GetValue<bool>().ShouldBeFalse();
    }
}
