using System.Text.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Agents.Consent.Views;
using ScribeWorks.WebApi.Features.Agents.Settings.Views;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Agents.Contracts;

// Every golden read into its record and written back keeps its shape, so the records and the files cannot drift apart.
public class GoldensRoundTripTests
{
    [TestCase(typeof(SetAgentsEnabledRequest), "agents/admin-agents-request.json")]
    [TestCase(typeof(ConsentDecisionRequest), "agents/consent-decision-request.json")]
    [TestCase(typeof(ConsentDecisionView), "agents/consent-decision.json")]
    [TestCase(typeof(AgentsPageView), "agents/agents-page.json")]
    [TestCase(typeof(AgentsPageView), "agents/agents-page-empty.json")]
    [TestCase(typeof(ActivityPageView), "agents/activity-page.json")]
    [TestCase(typeof(ConsentView), "agents/consent-ready.json")]
    [TestCase(typeof(ConsentView), "agents/consent-sign-in.json")]
    [TestCase(typeof(ConsentView), "agents/consent-waiting.json")]
    [TestCase(typeof(ConsentView), "agents/consent-agents-off.json")]
    [TestCase(typeof(ConsentView), "agents/consent-gone.json")]
    public void Goldens_ShouldRoundTrip(Type type, string goldenPath)
    {
        var record = Golden.Load(goldenPath).Deserialize(type, JsonSerializerOptions.Web);
        record.ShouldNotBeNull();

        var actual = JsonSerializer.SerializeToNode(record, type, JsonSerializerOptions.Web);

        ContractShape.AssertMatches(actual, goldenPath);
        AssertSameValues(Golden.Load(goldenPath), actual);
    }

    // The shape check ignores values, so also pin that enum members keep their lowercase names.
    private static void AssertSameValues(JsonNode golden, JsonNode? actual)
        => actual!.ToJsonString().ShouldBe(golden.ToJsonString(), "a round trip changes no value");
}
