using System.Text.Json.Nodes;

namespace ScribeWorks.WebApi.Tests.Contracts;

public class ContractShapeTests
{
    private const string GOLDEN = "recordings/rename-request.json";

    [Test]
    public void ContractShape_WhenKeyMissing_ShouldFail()
    {
        Should.Throw<ShouldAssertException>(() => ContractShape.AssertMatches(JsonNode.Parse("{}"), GOLDEN));
    }

    [Test]
    public void ContractShape_WhenExtraKey_ShouldFail()
    {
        Should.Throw<ShouldAssertException>(() =>
            ContractShape.AssertMatches(JsonNode.Parse("""{"title":"a","extra":1}"""), GOLDEN));
    }

    [Test]
    public void ContractShape_WhenKindDiffers_ShouldFail()
    {
        Should.Throw<ShouldAssertException>(() => ContractShape.AssertMatches(JsonNode.Parse("""{"title":5}"""), GOLDEN));
    }
}
