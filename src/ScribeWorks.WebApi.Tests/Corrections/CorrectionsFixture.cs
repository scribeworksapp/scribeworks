using Microsoft.EntityFrameworkCore;
using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using ScribeWorks.WebApi.Features.Cleanup.Pipeline;
using ScribeWorks.WebApi.Features.Corrections.Contracts;
using ScribeWorks.WebApi.Features.Summaries.Pipeline;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Tests.Recordings;

namespace ScribeWorks.WebApi.Tests.Corrections;

// Shared plumbing for the corrections fixtures: a recording with audio through the public API, and the admin's server switch.
public abstract class CorrectionsFixture : RecordingsFixture
{
    private int _next;

    // No worker runs, so an upload's queued clean-up and summary stay rows a test can remove, and correcting is never held by a running clean-up.
    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        foreach (var worker in services.Where(d => d.ServiceType == typeof(IHostedService) && (d.ImplementationType == typeof(CleanupWorker) || d.ImplementationType == typeof(SummaryWorker))).ToList())
        {
            services.Remove(worker);
        }
    };

    // A person who has joined, with a recording of their own that has audio on the server and nothing queued on it, so a correction is allowed
    // whatever the service does. Returns the person's client, the recording and its first line as it reads now.
    protected async Task<(HttpClient Client, Guid Id, string Line)> JoinedWithRecordingAsync(string name)
    {
        var client = ClientFor(await TestUsers.ApprovedAsync($"{name}@example.test"));
        var id = await RecordingAsync(client, withAudio: true);
        (await client.PutAsJsonAsync("/api/settings/improve-transcription", new SetImproveTranscriptionRequest(true))).EnsureSuccessStatusCode();
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.Summaries.RemoveRange(await db.Summaries.Where(s => s.RecordingId == id).ToListAsync());
        db.CleanTranscripts.RemoveRange(await db.CleanTranscripts.Where(t => t.RecordingId == id).ToListAsync());
        await db.SaveChangesAsync();
        var line = await db.RecordingSegments.AsNoTracking().Where(s => s.RecordingId == id && s.Index == 0).Select(s => s.Text).SingleAsync();
        return (client, id, line);
    }

    // The request a person makes on the first line: the raw view, with the line as they saw it.
    protected static CorrectLineRequest CorrectionOf(string line) => new("raw", line.Replace("let's", "let us", StringComparison.Ordinal), line);

    // A recording of the person's own, with or without its audio on the server.
    protected async Task<Guid> RecordingAsync(HttpClient client, bool withAudio)
    {
        var id = await CreateAsync(client, NewRequest($"corrections-{Interlocked.Increment(ref _next)}"));
        if (withAudio)
        {
            (await PutAudioAsync(client, id, [1, 2, 3])).EnsureSuccessStatusCode();
        }

        return id;
    }

    // Runs the body with the server switch set, and puts it back on afterwards.
    protected async Task WithServerSwitchAsync(bool enabled, Func<Task> body)
    {
        await SetServerSwitchAsync(enabled);
        try
        {
            await body();
        }
        finally
        {
            await SetServerSwitchAsync(true);
        }
    }

    private async Task SetServerSwitchAsync(bool enabled)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var settings = await db.ServerSettings.SingleAsync(s => s.Id == ServerSettings.ROW_ID);
        settings.ImproveTranscriptionEnabled = enabled;
        await db.SaveChangesAsync();
    }
}
