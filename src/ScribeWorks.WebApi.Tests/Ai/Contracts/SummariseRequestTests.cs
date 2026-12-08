using System.Text.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Summaries.Contracts;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Ai.Contracts;

[TestFixture]
public class SummariseRequestTests
{
    [Test]
    public void Model_ShouldBeOptional()
    {
        var without = Golden.Load("summaries/summarise-request.json").Deserialize<SummariseRequest>(JsonSerializerOptions.Web);
        var empty = JsonSerializer.Deserialize<SummariseRequest>("{}", JsonSerializerOptions.Web);
        var with = Golden.Load("summaries/summarise-request-model.json").Deserialize<SummariseRequest>(JsonSerializerOptions.Web);

        without!.Model.ShouldBeNull();
        empty!.Model.ShouldBeNull();
        with!.Model.ShouldNotBeNull();
        JsonNode? back = JsonSerializer.SerializeToNode(with, JsonSerializerOptions.Web);
        ContractShape.AssertMatches(back, "summaries/summarise-request-model.json");
    }
}
