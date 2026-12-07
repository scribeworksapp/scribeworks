using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Tests.Summaries.Llm;

[TestFixture]
public class LlmEndpointTests
{
    [Test]
    public void ToString_ShouldNotContainTheKey()
    {
        var endpoint = new LlmEndpoint("https://example.com/v1", "sk-secret-key", "model", 8192, ProviderId: Guid.NewGuid(), IsOpenRouter: true);

        endpoint.ToString().ShouldNotContain("sk-secret-key");
    }
}
