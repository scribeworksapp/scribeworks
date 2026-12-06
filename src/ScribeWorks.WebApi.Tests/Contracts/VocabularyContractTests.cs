using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Vocabulary.Contracts;
using ScribeWorks.WebApi.Tests.Cleanup;

namespace ScribeWorks.WebApi.Tests.Contracts;

// C-V1 to C-V4 and C-V7 over the stub service: shapes from the goldens, guards for real. The vocabulary lane (S4) keeps these
// tests and makes the service real; the guards and the shapes must not change.
[TestFixture]
public class VocabularyContractTests : CleanupFixture
{
    private const string VOCABULARY = "/api/vocabulary";

    [SetUp]
    public async Task EmptyVocabulary() => await Seed.ClearVocabularyAsync();

    [Test]
    public async Task GetVocabulary_ForMineAndServer_ShouldMatchTheirGoldens()
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("vocab-get-member@example.test"));

        ContractShape.AssertMatches(await member.GetFromJsonAsync<JsonNode>($"{VOCABULARY}?list=mine"), "vocabulary/page-mine.json");
        ContractShape.AssertMatches(await member.GetFromJsonAsync<JsonNode>($"{VOCABULARY}?list=server"), "vocabulary/page-server-member.json");
        ContractShape.AssertMatches(await Client.GetFromJsonAsync<JsonNode>($"{VOCABULARY}?list=server"), "vocabulary/page-server-admin.json");
        (await member.GetFromJsonAsync<JsonNode>($"{VOCABULARY}?list=server"))!["canEditServer"]!.GetValue<bool>().ShouldBeFalse();
        (await Client.GetFromJsonAsync<JsonNode>($"{VOCABULARY}?list=server"))!["canEditServer"]!.GetValue<bool>().ShouldBeTrue();
    }

    [Test]
    public async Task GetVocabulary_WhenListIsUnknown_ShouldReturnAFieldError()
    {
        var response = await Client.GetAsync($"{VOCABULARY}?list=everyone");

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        await ContractErrors.AssertShapeAsync(response, "vocabulary/error-field.json", "list");
    }

    [Test]
    public async Task PostVocabulary_WhenMemberWritesServerList_ShouldReturn403()
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("vocab-post-server@example.test"));
        var request = Golden.Load("vocabulary/add-request.json");
        request["list"] = "server";

        var response = await member.PostAsJsonAsync(VOCABULARY, request);

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        await ContractErrors.AssertShapeAsync(response, "vocabulary/error-forbidden.json");
    }

    [Test]
    public async Task PostVocabulary_WhenWriteAsIsBlank_ShouldReturnAFieldError()
    {
        var request = Golden.Load("vocabulary/add-request.json");
        request["writeAs"] = "   ";

        var response = await Client.PostAsJsonAsync(VOCABULARY, request);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        await ContractErrors.AssertShapeAsync(response, "vocabulary/error-field.json", "writeAs");
    }

    [Test]
    public async Task PostVocabulary_WhenSourceIsUnknown_ShouldReturnAFieldError()
    {
        var request = Golden.Load("vocabulary/add-request.json");
        request["source"] = "magic";

        var response = await Client.PostAsJsonAsync(VOCABULARY, request);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        await ContractErrors.AssertShapeAsync(response, "vocabulary/error-field.json", "source");
    }

    [Test]
    public async Task PostVocabulary_WhenRecordingIsNotTheirs_ShouldReturn404()
    {
        var recordingId = await UploadAsync();
        using var member = ClientFor(await TestUsers.ApprovedAsync("vocab-post-stranger@example.test"));
        var request = Golden.Load("vocabulary/add-request.json");
        request["cleanUpRecordingIds"] = new JsonArray(recordingId.ToString());

        var response = await member.PostAsJsonAsync(VOCABULARY, request);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task PostVocabulary_WhenValid_ShouldReturn201WithTheAddResultShape()
    {
        var request = Golden.Load("vocabulary/add-request.json");
        request["cleanUpRecordingIds"] = new JsonArray((await UploadAsync()).ToString());

        var response = await Client.PostAsJsonAsync(VOCABULARY, request);

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        ContractShape.AssertMatches(await response.Content.ReadFromJsonAsync<JsonNode>(), "vocabulary/add-result.json");
    }

    [Test]
    public async Task PutVocabulary_WhenTermIsTheirs_ShouldMatchTheTermRowGolden()
    {
        var termId = await Seed.TermAsync(await Seed.UserIdAsync(ADMIN_EMAIL), "kubectl", ["cube control"]);

        var response = await Client.PutAsJsonAsync($"{VOCABULARY}/{termId}", Golden.Load("vocabulary/update-request.json"));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await response.Content.ReadFromJsonAsync<JsonNode>(), "vocabulary/term-row.json");
    }

    [Test]
    public async Task PutVocabulary_WhenMemberChangesAServerTerm_ShouldReturn403()
    {
        var termId = await Seed.TermAsync(null, "Halyard", ["hal yard"]);
        using var member = ClientFor(await TestUsers.ApprovedAsync("vocab-put-server@example.test"));

        var response = await member.PutAsJsonAsync($"{VOCABULARY}/{termId}", Golden.Load("vocabulary/update-request.json"));

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        await ContractErrors.AssertShapeAsync(response, "vocabulary/error-forbidden.json");
    }

    [Test]
    public async Task PutVocabulary_WhenTermBelongsToSomeoneElse_ShouldReturn404()
    {
        var termId = await Seed.TermAsync(await Seed.UserIdAsync(ADMIN_EMAIL), "private", ["priv"]);
        using var member = ClientFor(await TestUsers.ApprovedAsync("vocab-put-stranger@example.test"));

        var response = await member.PutAsJsonAsync($"{VOCABULARY}/{termId}", Golden.Load("vocabulary/update-request.json"));

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        await ContractErrors.AssertShapeAsync(response, "vocabulary/error-not-found.json");
    }

    [Test]
    public async Task PutVocabulary_WhenWriteAsIsBlank_ShouldReturnAFieldError()
    {
        var termId = await Seed.TermAsync(await Seed.UserIdAsync(ADMIN_EMAIL), "blankable");
        var request = Golden.Load("vocabulary/update-request.json");
        request["writeAs"] = "";

        var response = await Client.PutAsJsonAsync($"{VOCABULARY}/{termId}", request);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        await ContractErrors.AssertShapeAsync(response, "vocabulary/error-field.json", "writeAs");
    }

    [Test]
    public async Task DeleteVocabulary_ShouldReturn204()
    {
        var termId = await Seed.TermAsync(await Seed.UserIdAsync(ADMIN_EMAIL), "deletable", ["delete able"]);

        var response = await Client.DeleteAsync($"{VOCABULARY}/{termId}");

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
    }

    [Test]
    public async Task DeleteVocabulary_WhenTermDoesNotExist_ShouldReturn404()
    {
        var response = await Client.DeleteAsync($"{VOCABULARY}/{Guid.NewGuid()}");

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task GetAffected_ShouldMatchTheAffectedGolden()
    {
        var response = await Client.GetAsync($"{VOCABULARY}/affected?heard=cube%20control&heard=cube%20cuttle&exclude={Guid.NewGuid()}");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await response.Content.ReadFromJsonAsync<JsonNode>(), "vocabulary/affected.json");
    }

    [Test]
    public async Task GetAffected_WhenNoFormIsGiven_ShouldReturnAFieldError()
    {
        var response = await Client.GetAsync($"{VOCABULARY}/affected");

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        await ContractErrors.AssertShapeAsync(response, "vocabulary/error-field.json", "heard");
    }

    [Test]
    public async Task PostReclean_ShouldReturn202WithTheRecleanShape()
    {
        var request = Golden.Load("vocabulary/reclean-request.json");
        request["recordingIds"] = new JsonArray((await UploadAsync()).ToString());

        var response = await Client.PostAsJsonAsync($"{VOCABULARY}/reclean", request);

        response.StatusCode.ShouldBe(HttpStatusCode.Accepted);
        ContractShape.AssertMatches(await response.Content.ReadFromJsonAsync<JsonNode>(), "vocabulary/reclean.json");
    }

    [Test]
    public async Task PostReclean_WhenRecordingIsNotTheirs_ShouldReturn404()
    {
        var recordingId = await UploadAsync();
        using var member = ClientFor(await TestUsers.ApprovedAsync("vocab-reclean-stranger@example.test"));

        var response = await member.PostAsJsonAsync($"{VOCABULARY}/reclean", new { recordingIds = new[] { recordingId } });

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task PostReclean_WhenNoRecordingIsGiven_ShouldReturnAFieldError()
    {
        var response = await Client.PostAsJsonAsync($"{VOCABULARY}/reclean", new { recordingIds = Array.Empty<Guid>() });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        await ContractErrors.AssertShapeAsync(response, "vocabulary/error-field.json", "recordingIds");
    }

    [Test]
    public async Task GetPhoneVocabulary_ShouldMatchThePhoneGolden()
    {
        var response = await Client.GetAsync($"{VOCABULARY}/phone");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await response.Content.ReadFromJsonAsync<JsonNode>(), "vocabulary/phone.json");
    }

    [TestCase("vocabulary/page-mine.json")]
    [TestCase("vocabulary/page-server-member.json")]
    [TestCase("vocabulary/page-server-admin.json")]
    public void Pages_WhenRoundTripped_ShouldMatchTheirGolden(string golden)
    {
        ContractErrors.RoundTrip<VocabularyPageView>(golden).ShouldNotBeNull();
    }

    [Test]
    public void Goldens_WhenRoundTripped_ShouldMatchTheirViews()
    {
        ContractErrors.RoundTrip<TermRowView>("vocabulary/term-row.json").ShouldNotBeNull();
        ContractErrors.RoundTrip<AddTermResult>("vocabulary/add-result.json").ShouldNotBeNull();
        ContractErrors.RoundTrip<AffectedView>("vocabulary/affected.json").ShouldNotBeNull();
        ContractErrors.RoundTrip<RecleanResult>("vocabulary/reclean.json").ShouldNotBeNull();
        ContractErrors.RoundTrip<PhoneVocabularyView>("vocabulary/phone.json").ShouldNotBeNull();
        ContractErrors.RoundTrip<AddTermRequest>("vocabulary/add-request.json").ShouldNotBeNull();
        ContractErrors.RoundTrip<UpdateTermRequest>("vocabulary/update-request.json").ShouldNotBeNull();
        ContractErrors.RoundTrip<RecleanRequest>("vocabulary/reclean-request.json").ShouldNotBeNull();
    }

}
