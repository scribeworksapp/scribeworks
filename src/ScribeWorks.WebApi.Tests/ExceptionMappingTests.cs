using System.Net;
using System.Net.Http.Json;
using ScribeWorks.WebApi.Tests.Dtos;

namespace ScribeWorks.WebApi.Tests;

[TestFixture]
public class ExceptionMappingTests : ApiTestFixture
{
    [Test]
    public async Task ExceptionFilter_WhenUnsupportedMediaType_ShouldReturn415()
    {
        var response = await Client.GetAsync("/api/probes/unsupported-media-type");

        response.StatusCode.ShouldBe(HttpStatusCode.UnsupportedMediaType);
        (await response.Content.ReadFromJsonAsync<ErrorDto>())!.Error.ShouldBe("audio/x-nope");
    }

    [Test]
    public async Task ExceptionFilter_WhenTooManyRequests_ShouldReturn429()
    {
        var response = await Client.GetAsync("/api/probes/too-many-requests");

        response.StatusCode.ShouldBe(HttpStatusCode.TooManyRequests);
        (await response.Content.ReadFromJsonAsync<ErrorDto>())!.Error.ShouldBe("slow down");
    }
}
