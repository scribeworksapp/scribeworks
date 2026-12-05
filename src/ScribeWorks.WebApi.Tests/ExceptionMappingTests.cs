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

    [Test]
    public async Task Forbidden_ShouldMapTo403()
    {
        var response = await Client.GetAsync("/api/probes/forbidden");

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await response.Content.ReadFromJsonAsync<ErrorDto>())!.Error.ShouldBe("owner_only");
    }

    [Test]
    public async Task Gone_ShouldMapTo410()
    {
        var response = await Client.GetAsync("/api/probes/gone");

        response.StatusCode.ShouldBe(HttpStatusCode.Gone);
        (await response.Content.ReadFromJsonAsync<ErrorDto>())!.Error.ShouldBe("invite_used");
    }
}
