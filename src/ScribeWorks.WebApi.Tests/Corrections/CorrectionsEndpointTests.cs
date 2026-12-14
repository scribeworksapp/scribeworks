using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Corrections.Contracts;

namespace ScribeWorks.WebApi.Tests.Corrections;

// The correction, undo and admin routes while their services are stand-ins: who may reach them, and that they answer in the final shape.
[TestFixture]
public class CorrectionsEndpointTests : CorrectionsFixture
{
    private static readonly CorrectLineRequest Request = new("clean", "Okay, let us start with the roadmap.", "Okay, let's start with the roadmap.");

    private static string CorrectUrl(Guid id) => $"/api/recordings/{id}/segments/0/correction";

    private static string UndoUrl(Guid id) => $"/api/recordings/{id}/corrections/{Guid.NewGuid()}/undo";

    private static async Task<JsonNode> BodyAsync(HttpResponseMessage response) => (await response.Content.ReadFromJsonAsync<JsonNode>())!;

    [Test]
    public async Task Correct_WhenSignedOut_ShouldReturn401()
    {
        var id = await RecordingAsync(Client, withAudio: true);

        (await AnonymousClient.PostAsJsonAsync(CorrectUrl(id), Request)).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await AnonymousClient.PostAsync(UndoUrl(id), null)).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task Correct_WhenNotOwner_ShouldReturn404()
    {
        var id = await RecordingAsync(Client, withAudio: true);
        using var other = ClientFor(await TestUsers.ApprovedAsync("corrections-stranger@example.test"));

        (await other.PostAsJsonAsync(CorrectUrl(id), Request)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await other.PostAsync(UndoUrl(id), null)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Correct_WhenOwner_ShouldReturnTheRecordingPage()
    {
        var id = await RecordingAsync(Client, withAudio: true);

        var response = await Client.PostAsJsonAsync(CorrectUrl(id), Request);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await BodyAsync(response);
        body["page"]!["id"]!.GetValue<Guid>().ShouldBe(id);
        body["writeAs"].ShouldBeNull();
    }

    [Test]
    public async Task Undo_WhenOwner_ShouldReturnTheRecordingPage()
    {
        var id = await RecordingAsync(Client, withAudio: true);

        var response = await Client.PostAsync(UndoUrl(id), null);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await BodyAsync(response))["page"]!["id"]!.GetValue<Guid>().ShouldBe(id);
    }

    [Test]
    public async Task AdminCorrections_WhenNotAdmin_ShouldReturnAdminsOnly()
    {
        using var person = ClientFor(await TestUsers.ApprovedAsync("corrections-not-admin@example.test"));

        var get = await person.GetAsync("/api/admin/corrections?days=90");
        var put = await person.PutAsJsonAsync("/api/admin/corrections/settings", new SetCorrectionsEnabledRequest(false));

        get.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await BodyAsync(get))["error"]!.GetValue<string>().ShouldBe("admins_only");
        put.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await BodyAsync(put))["error"]!.GetValue<string>().ShouldBe("admins_only");
    }

    [Test]
    public async Task AdminCorrections_WhenAdmin_ShouldReturnThePage()
    {
        var response = await Client.GetAsync("/api/admin/corrections?days=30");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await BodyAsync(response))["enabled"]!.GetValue<bool>().ShouldBeTrue();
    }

    [Test]
    public async Task AdminCorrections_WhenSignedOut_ShouldReturn401()
    {
        (await AnonymousClient.GetAsync("/api/admin/corrections")).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }
}
