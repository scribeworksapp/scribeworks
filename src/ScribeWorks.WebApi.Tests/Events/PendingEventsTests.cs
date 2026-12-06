using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Tests.Auth;

namespace ScribeWorks.WebApi.Tests.Events;

// With the in-memory queue, events still waiting when the host stops are kept on disk beside the database and sent after the
// next start (D32).
[TestFixture]
public class PendingEventsTests
{
    private const string ADMIN_EMAIL = "admin@example.test";

    private static readonly DateTimeOffset At = new(2026, 1, 2, 3, 4, 5, TimeSpan.Zero);

    private string _dbPath = null!;

    private string PendingPath => Path.Combine(Path.GetDirectoryName(_dbPath)!, "pending-events.jsonl");

    [SetUp]
    public void NewDatabaseFolder() => _dbPath = TestAppFactory.NewDatabasePath();

    [TearDown]
    public void DeleteDatabaseFolder() => TestAppFactory.DeleteDatabase(_dbPath);

    [Test]
    public async Task Stop_WhenEventsAreStillQueued_ShouldWriteThemBesideTheDatabase()
    {
        var stuck = new StuckOutlet();
        var factory = Host(stuck);
        var email = await new TestUsers(factory.Services, ADMIN_EMAIL).AdminAsync();
        using (var client = factory.CreateClient())
        {
            client.DefaultRequestHeaders.Add(TestAuthHandler.HEADER, email);
            await PostRecordingAsync(client, "pending-1");
            await PostRecordingAsync(client, "pending-2");
            await stuck.WaitUntilStartedAsync();
        }

        await factory.DisposeAsync();

        // The first event was in the outlet's hands; the other three were still queued.
        var lines = await File.ReadAllLinesAsync(PendingPath);
        lines.Length.ShouldBe(3);
        lines.Select(line => JsonSerializer.Deserialize<RecordingEvent>(line, EventJson.Options)!.Type)
            .ShouldBe([EventTypes.RECORDING_UPLOADED, EventTypes.TRANSCRIPT_READY, EventTypes.RECORDING_UPLOADED]);
    }

    [Test]
    public async Task Start_WhenPendingEventsFileExists_ShouldDispatchThemAndDeleteIt()
    {
        var first = new RecordingEvent(EventIds.New(At), EventTypes.TRANSCRIPT_READY, At, Guid.NewGuid(), Guid.NewGuid(), null, new Dictionary<string, string>());
        var second = first with { Id = EventIds.New(At), Type = EventTypes.RECORDING_DELETED };
        await File.WriteAllLinesAsync(PendingPath, [JsonSerializer.Serialize(first, EventJson.Options), JsonSerializer.Serialize(second, EventJson.Options)]);
        var outlet = new CapturingOutlet();

        await using var factory = Host(outlet);
        _ = factory.Server;

        (await outlet.NextAsync()).Id.ShouldBe(first.Id);
        (await outlet.NextAsync()).Id.ShouldBe(second.Id);
        File.Exists(PendingPath).ShouldBeFalse();
    }

    private static async Task PostRecordingAsync(HttpClient client, string externalId)
    {
        var response = await client.PostAsJsonAsync("/api/recordings", new
        {
            sourceKind = "plaud",
            sourceName = "Plaud NotePin",
            externalId,
            title = "Plaud",
            recordedAt = "2026-12-05T07:15:00+07:00",
            durationMs = 1000,
            segments = new[] { new { startMs = 0, endMs = 1000, text = "Hello." } },
        });
        response.EnsureSuccessStatusCode();
    }

    private WebApplicationFactory<ApiMarker> Host(IEventOutlet outlet)
        => TestAppFactory.Create(_dbPath, ADMIN_EMAIL, new Microsoft.Extensions.Time.Testing.FakeTimeProvider(), null, null,
            services => services.AddSingleton(outlet));

    // Holds the first event it gets until the host is stopping, so later ones stay in the queue.
    private sealed class StuckOutlet : IEventOutlet
    {
        public TaskCompletionSource Started { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);

        public string Name => "stuck";

        public async Task WaitUntilStartedAsync()
        {
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
            await using var _ = timeout.Token.Register(() => Started.TrySetCanceled());
            await Started.Task;
        }

        public async Task HandleAsync(RecordingEvent e, CancellationToken ct)
        {
            Started.TrySetResult();
            await Task.Delay(Timeout.Infinite, ct);
        }
    }
}
