using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Recordings.Sharing.Contracts;

namespace ScribeWorks.WebApi.Tests.Recordings;

// Shared plumbing for the recordings fixtures: a temp blob folder per fixture, and uploads through the public API.
public abstract class RecordingsFixture : ApiTestFixture
{
    private readonly string _blobPath = Path.Combine(Path.GetTempPath(), $"scribe-works-blobs-{Guid.NewGuid():N}");

    protected string BlobPath => _blobPath;

    protected override Dictionary<string, string?> ExtraConfig => new() { ["SCRIBEWORKS_BLOB_PATH"] = _blobPath };

    [OneTimeTearDown]
    public void DeleteBlobs()
    {
        if (Directory.Exists(_blobPath))
        {
            Directory.Delete(_blobPath, recursive: true);
        }
    }

    protected static CreateRecordingRequest NewRequest(
        string externalId,
        string sourceKind = "plaud",
        string title = "Plaud · 5 Dec 07:15",
        string? phoneName = "Pixel 9")
        => new(
            sourceKind,
            "Plaud NotePin",
            externalId,
            title,
            new DateTimeOffset(2026, 12, 5, 7, 15, 0, TimeSpan.FromHours(7)),
            3_723_000,
            phoneName,
            "en",
            "whisper-small",
            [
                new SegmentInput(0, 4200, "Okay, let's start with the roadmap."),
                new SegmentInput(4200, 9800, "First item is the mobile release."),
                new SegmentInput(3_723_000 - 1000, 3_723_000, "Thanks everyone."),
            ],
            CopiedAt: new DateTimeOffset(2026, 12, 5, 8, 12, 0, TimeSpan.FromHours(7)),
            TranscribedAt: new DateTimeOffset(2026, 12, 5, 8, 29, 0, TimeSpan.FromHours(7)));

    protected static async Task<Guid> CreateAsync(HttpClient client, CreateRecordingRequest request)
    {
        var response = await client.PostAsJsonAsync("/api/recordings", request);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<CreateRecordingResponse>())!.Id;
    }

    protected static Task<HttpResponseMessage> PutAudioAsync(HttpClient client, Guid id, byte[] bytes, string contentType = "audio/mp4")
    {
        var content = new ByteArrayContent(bytes);
        content.Headers.TryAddWithoutValidation("Content-Type", contentType);
        return client.PutAsync($"/api/recordings/{id}/audio", content);
    }

    protected static async Task<JsonNode?> JsonOf(HttpResponseMessage response) => await response.Content.ReadFromJsonAsync<JsonNode>();

    // The sharing helpers every sharing test uses (C5). Each returns the response so a test can assert any status.

    // The id of an approved person other than the caller, found through the people search by their email.
    protected static async Task<Guid> UserIdOfAsync(HttpClient client, string email)
    {
        var found = await client.GetFromJsonAsync<PeopleSearchView>($"/api/people?q={Uri.EscapeDataString(email)}");
        return found!.People.Single(p => p.Email == email).UserId;
    }

    protected static Task<HttpResponseMessage> ShareAsync(HttpClient ownerClient, Guid id, params Guid[] userIds)
        => ownerClient.PostAsJsonAsync($"/api/recordings/{id}/sharing/people", new AddSharePeopleRequest(userIds));

    protected static Task<HttpResponseMessage> SetLinkScopeAsync(HttpClient ownerClient, Guid id, string scope)
        => ownerClient.PutAsJsonAsync($"/api/recordings/{id}/sharing/link", new SetLinkScopeRequest(scope));

    protected static Task<HttpResponseMessage> OpenAsViewerAsync(HttpClient viewerClient, Guid id) => viewerClient.GetAsync($"/api/recordings/{id}");

    protected static Task<HttpResponseMessage> HideAsync(HttpClient viewerClient, Guid id) => viewerClient.PostAsync($"/api/recordings/{id}/hide", null);
}
