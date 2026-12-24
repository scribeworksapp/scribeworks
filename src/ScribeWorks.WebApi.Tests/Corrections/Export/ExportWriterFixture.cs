using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Corrections.Export;

namespace ScribeWorks.WebApi.Tests.Corrections.Export;

// The export endpoint with a selection a test hands it (FakeCorrectionsExport), so the writer is tested apart from the selection.
public abstract class ExportWriterFixture : CorrectionsFixture
{
    protected ExportSelection Selection { get; set; } = new(90, [], []);

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        base.ConfigureTestServices!(services);
        services.RemoveAll<ICorrectionsExport>();
        services.AddScoped<ICorrectionsExport>(sp => new FakeCorrectionsExport(sp.GetRequiredService<AppDbContext>(), Selection));
    };

    // A recording with the given audio on the server, as its owner would upload it. Returns the blob key the selection names.
    protected async Task<string> AudioKeyAsync(byte[] audio, string contentType = "audio/wav")
    {
        var (client, id, _) = await JoinedWithRecordingAsync($"export-{Guid.NewGuid():N}");
        using var owner = client;
        (await PutAudioAsync(owner, id, audio, contentType)).EnsureSuccessStatusCode();
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.Recordings.AsNoTracking().Where(r => r.Id == id).Select(r => r.AudioBlobKey!).SingleAsync();
    }

    protected async Task<ExportZip> ExportAsync()
    {
        var response = await Client.GetAsync("/api/admin/corrections/export?days=90");
        response.EnsureSuccessStatusCode();
        return await ExportZip.ReadAsync(response);
    }

    protected static ExportLine Line(
        int index,
        long startMs,
        long endMs,
        string text = "we use kubectl daily",
        string? cleanText = "We use kubectl daily.",
        string? language = "en")
        => new(
            $"r0001-l{index:0000}",
            index,
            startMs,
            endMs,
            text,
            "we use cube control daily",
            cleanText,
            language,
            [new ExportChange("misheard", "cube control", "kubectl", "cube control", "kubectl")],
            new ExportRun("parakeet-tdt-0.6b-v3-int8", "2026.11", "upload", "Pixel 8", "1.9.0", "Android 16", false),
            "light",
            "deepseek-v4.1-flash");
}
