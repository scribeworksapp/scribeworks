using ScribeWorks.WebApi.Features.Agents;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Tests.Agents.Data;

[TestFixture]
public class RecordingLinksTests
{
    private static readonly Guid Id = Guid.Parse("11111111-2222-3333-4444-555555555555");

    [Test]
    public void RecordingLinks_ShouldUsePublicUrlAndWholeSeconds()
    {
        var links = new RecordingLinks(new FixedUrls("https://scribe.example.com"));

        links.For(Id).ShouldBe("https://scribe.example.com/recordings/11111111-2222-3333-4444-555555555555");
        links.At(Id, 0).ShouldEndWith("?t=0");
        links.At(Id, 83_999).ShouldEndWith("?t=83");
        links.At(Id, 3_723_000).ShouldBe("https://scribe.example.com/recordings/11111111-2222-3333-4444-555555555555?t=3723");
    }

    private sealed class FixedUrls(string baseUrl) : IPublicUrls
    {
        public string Base => baseUrl;

        public string Mcp => $"{baseUrl}/mcp";

        public string AdvertisedMcp => Mcp;
    }
}
