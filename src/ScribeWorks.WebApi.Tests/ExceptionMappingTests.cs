using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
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
    public async Task BadRequest_WhenFieldGiven_ShouldReturnField()
    {
        var response = await Client.GetAsync("/api/probes/bad-request-field");

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        var body = (await response.Content.ReadFromJsonAsync<JsonNode>())!;
        body["error"]!.GetValue<string>().ShouldBe("A template needs a name.");
        body["field"]!.GetValue<string>().ShouldBe("name");
    }

    [Test]
    public async Task Conflict_WhenBodyGiven_ShouldReturnThatBody()
    {
        var response = await Client.GetAsync("/api/probes/conflict-body");

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        var body = (await response.Content.ReadFromJsonAsync<JsonNode>())!;
        body["error"]!.GetValue<string>().ShouldBe("line_changed");
        body["currentText"]!.GetValue<string>().ShouldBe("It now says this.");
    }

    [Test]
    public async Task BadRequest_WhenNoField_ShouldOmitField()
    {
        var response = await Client.GetAsync("/api/probes/bad-request-no-field");

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        var body = (await response.Content.ReadFromJsonAsync<JsonNode>())!.AsObject();
        body["error"]!.GetValue<string>().ShouldBe("Not a thing.");
        body.ContainsKey("field").ShouldBeFalse();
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
