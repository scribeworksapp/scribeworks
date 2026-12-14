using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Tests.Recordings;

namespace ScribeWorks.WebApi.Tests.Corrections;

// Shared plumbing for the corrections fixtures: a recording with audio through the public API, and the admin's server switch.
public abstract class CorrectionsFixture : RecordingsFixture
{
    private int _next;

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
