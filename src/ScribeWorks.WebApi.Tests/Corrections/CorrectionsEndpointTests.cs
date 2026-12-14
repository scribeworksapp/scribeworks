using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Corrections.Contracts;

namespace ScribeWorks.WebApi.Tests.Corrections;

// The correction, undo and admin routes while their services are stand-ins: who may reach them, and that they answer in the final shape.
[TestFixture]
public class CorrectionsEndpointTests : CorrectionsFixture
{
    private static string CorrectUrl(Guid id) => $"/api/recordings/{id}/segments/0/correction";

    private static string UndoUrl(Guid id, Guid correctionId) => $"/api/recordings/{id}/corrections/{correctionId}/undo";

    private static async Task<JsonNode> BodyAsync(HttpResponseMessage response) => (await response.Content.ReadFromJsonAsync<JsonNode>())!;

    [Test]
    public async Task Correct_WhenSignedOut_ShouldReturn401()
    {
        var (_, id, line) = await JoinedWithRecordingAsync("corrections-signed-out");

        (await AnonymousClient.PostAsJsonAsync(CorrectUrl(id), CorrectionOf(line))).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await AnonymousClient.PostAsync(UndoUrl(id, Guid.NewGuid()), null)).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task Correct_WhenNotOwner_ShouldReturn404()
    {
        var (_, id, line) = await JoinedWithRecordingAsync("corrections-owner");
        var (stranger, _, _) = await JoinedWithRecordingAsync("corrections-stranger");
        using var strangerClient = stranger;

        (await stranger.PostAsJsonAsync(CorrectUrl(id), CorrectionOf(line))).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await stranger.PostAsync(UndoUrl(id, Guid.NewGuid()), null)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Correct_WhenOwner_ShouldReturnTheRecordingPage()
    {
        var (owner, id, line) = await JoinedWithRecordingAsync("corrections-owner-ok");
        using var ownerClient = owner;

        var response = await owner.PostAsJsonAsync(CorrectUrl(id), CorrectionOf(line));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await BodyAsync(response);
        body["page"]!["id"]!.GetValue<Guid>().ShouldBe(id);
        // The real rule (C2): a swap of one to three words offers a vocabulary rule, so the contraction expansion offers one.
        body["writeAs"]!["heardAs"]!.GetValue<string>().ShouldBe("let's");
        body["writeAs"]!["writeAs"]!.GetValue<string>().ShouldBe("let us");
    }

    [Test]
    public async Task Undo_WhenOwner_ShouldReturnTheRecordingPage()
    {
        var (owner, id, line) = await JoinedWithRecordingAsync("corrections-owner-undo");
        using var ownerClient = owner;
        var correctionId = (await BodyAsync(await owner.PostAsJsonAsync(CorrectUrl(id), CorrectionOf(line))))["correctionId"]!.GetValue<Guid>();

        var response = await owner.PostAsync(UndoUrl(id, correctionId), null);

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
