using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Summaries;
using ScribeWorks.WebApi.Tests.Contracts;
using ScribeWorks.WebApi.Tests.DeviceSessions;

namespace ScribeWorks.WebApi.Tests.Summaries;

// The recordings feature's hook into the summary queue, and the summary endpoints while their service is still the stub.
[TestFixture]
public class SummaryHooksTests : DeviceSignInFixture
{
    private readonly RecordingSummaryQueue _queue = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        services.RemoveAll<ISummaryQueue>();
        services.AddSingleton<ISummaryQueue>(_queue);
    };

    [Test]
    public async Task Create_WhenNewRecording_ShouldEnqueueOneAfterUploadJob()
    {
        var id = await CreateAsync(Client, "hook-new");

        var jobs = _queue.Jobs.Where(j => j.RecordingId == id).ToList();

        jobs.Count.ShouldBe(1);
        jobs[0].Reason.ShouldBe(SummaryJobReason.AfterUpload);
        jobs[0].TemplateId.ShouldBeNull();
    }

    [Test]
    public async Task Create_WhenRepeated_ShouldNotEnqueue()
    {
        var id = await CreateAsync(Client, "hook-repeat");

        var repeat = await CreateAsync(Client, "hook-repeat");

        repeat.ShouldBe(id);
        _queue.Jobs.Count(j => j.RecordingId == id).ShouldBe(1);
    }

    [Test]
    public async Task GetSummary_WhenStubbed_ShouldReturnCardShape()
    {
        var id = await CreateAsync(Client, "get-card");

        var response = await Client.GetAsync($"/api/recordings/{id}/summary");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await BodyOf(response), "summaries/summary-card-none.json");
    }

    [Test]
    public async Task GetSummary_WhenPhoneBearer_ShouldReturnCard()
    {
        var id = await CreateAsync(Client, "get-card-phone");
        using var phone = PhoneWith(SecretOf(await SignInPhoneAsync(Client)));

        var response = await phone.GetAsync($"/api/recordings/{id}/summary");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await BodyOf(response), "summaries/summary-card-none.json");
    }

    [Test]
    public async Task GetSummary_WhenSignedOut_Should401()
    {
        var response = await AnonymousClient.GetAsync($"/api/recordings/{Guid.NewGuid()}/summary");

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task GetSummary_WhenUnknownOrOthers_ShouldReturn404WithErrorShape()
    {
        var id = await CreateAsync(Client, "get-others");
        using var other = ClientFor(await TestUsers.ApprovedAsync("summary-other@example.test"));

        var unknown = await Client.GetAsync($"/api/recordings/{Guid.NewGuid()}/summary");
        var others = await other.GetAsync($"/api/recordings/{id}/summary");

        unknown.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        others.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        ContractShape.AssertMatches(await BodyOf(unknown), "summaries/error-not-found.json");
    }

    [Test]
    public async Task Summarise_WhenWithAndWithoutBody_ShouldReturn202WithCard()
    {
        var id = await CreateAsync(Client, "summarise");

        var withBody = await Client.PostAsJsonAsync($"/api/recordings/{id}/summary", new { templateId = Guid.NewGuid() });
        var withoutBody = await Client.PostAsync($"/api/recordings/{id}/summary", content: null);

        withBody.StatusCode.ShouldBe(HttpStatusCode.Accepted);
        withoutBody.StatusCode.ShouldBe(HttpStatusCode.Accepted);
        ContractShape.AssertMatches(await BodyOf(withoutBody), "summaries/summary-card-none.json");
    }

    [Test]
    public async Task Edit_WhenBlank_ShouldReturn400WithErrorShape()
    {
        var id = await CreateAsync(Client, "edit-blank");

        var response = await Client.PutAsJsonAsync($"/api/recordings/{id}/summary", new { markdown = "  " });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        ContractShape.AssertMatches(await BodyOf(response), "summaries/error-bad-request.json");
    }

    [Test]
    public async Task Versions_WhenStubbed_ShouldReturnEmptyHistory()
    {
        var id = await CreateAsync(Client, "versions");

        var response = await Client.GetAsync($"/api/recordings/{id}/summary/versions");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await BodyOf(response))["versions"]!.AsArray().Count.ShouldBe(0);
    }

    [Test]
    public async Task Restore_WhenNoSuchVersion_ShouldReturn404()
    {
        var id = await CreateAsync(Client, "restore");

        var response = await Client.PostAsync($"/api/recordings/{id}/summary/versions/1/restore", content: null);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Download_WhenBadFormatOrNoSummary_ShouldReturn400Or404()
    {
        var id = await CreateAsync(Client, "download");

        var bad = await Client.GetAsync($"/api/recordings/{id}/summary/download?format=pdf");
        var none = await Client.GetAsync($"/api/recordings/{id}/summary/download?format=md");

        bad.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        none.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    private static async Task<Guid> CreateAsync(HttpClient client, string externalId)
    {
        var request = new CreateRecordingRequest(
            "plaud",
            "Plaud NotePin",
            externalId,
            "Weekly planning",
            new DateTimeOffset(2026, 12, 5, 7, 15, 0, TimeSpan.FromHours(7)),
            60_000,
            "Pixel 9",
            "en",
            "whisper-small",
            [new SegmentInput(0, 4200, "Okay, let's start with the roadmap.")]);
        var response = await client.PostAsJsonAsync("/api/recordings", request);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<CreateRecordingResponse>())!.Id;
    }
}
