using System.Net;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Corrections.Export;
using ScribeWorks.WebApi.Tests.Corrections;
using ScribeWorks.WebApi.Tests.Corrections.Export;
using ScribeWorks.WebApi.Tests.Speakers.Engine;

namespace ScribeWorks.WebApi.Tests.Contracts;

// C5 for the export: the zip route, the file records and the page's export field, against src/contracts/admin-corrections/.
[TestFixture]
public class CorrectionsExportContractTests : CorrectionsFixture
{
    private readonly List<WebApplicationFactory<ApiMarker>> _factories = [];

    [TearDown]
    public void DisposeFactories()
    {
        _factories.ForEach(f => f.Dispose());
        _factories.Clear();
    }

    [Test]
    public async Task Export_WhenAdmin_ShouldStreamAZipThroughTestServer()
    {
        EngineRequirements.RequireFfmpeg();
        using var client = await ClientWithTwoLinesAsync();

        var response = await client.GetAsync("/api/admin/corrections/export?days=90");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var zip = await ExportZip.ReadAsync(response);
        zip.Names.ShouldBe(["audio/r0001-l0000.wav", "audio/r0001-l0001.wav", "manifest.jsonl", "export.json"]);
        zip.Summary["lines"]!.GetValue<int>().ShouldBe(2);
    }

    [Test]
    public async Task Export_WhenAdmin_ShouldReturnZipWithManifestAndSummary()
    {
        EngineRequirements.RequireFfmpeg();
        using var client = await ClientWithTwoLinesAsync();

        var response = await client.GetAsync("/api/admin/corrections/export?days=90");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        response.Content.Headers.ContentType!.MediaType.ShouldBe("application/zip");
        response.Headers.CacheControl!.NoStore.ShouldBeTrue();
        response.Content.Headers.ContentDisposition!.ToString().ShouldMatch("^attachment; filename=\"scribeworks-corrections-2026-01-02\\.zip\"$");
        var zip = await ExportZip.ReadAsync(response);
        zip.Names.ShouldBe(["audio/r0001-l0000.wav", "audio/r0001-l0001.wav", "manifest.jsonl", "export.json"]);
        zip.Manifest.Count.ShouldBe(2);
        ContractShape.AssertMatches(zip.Manifest[0], "admin-corrections/export-manifest-line.json");
        ContractShape.AssertMatches(zip.Summary, "admin-corrections/export-summary.json");
        zip.Summary["audio_seconds"]!.GetValue<double>().ShouldBe(6.3);
        zip.Summary["left_out"]!.AsArray().Select(l => $"{l!["reason"]}:{l["lines"]}").ShouldBe(["split_cut:2"]);
    }

    [Test]
    public async Task Export_WhenNotAdmin_ShouldMatchTheAdminsOnlyGolden()
    {
        using var person = ClientFor(await TestUsers.ApprovedAsync("corrections-export-person@example.test"));

        var response = await person.GetAsync("/api/admin/corrections/export");

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        await ContractErrors.AssertShapeAsync(response, "admin-corrections/error-admins-only.json");
    }

    [Test]
    public async Task Export_WhenServerSwitchOff_ShouldMatchTheOffGolden()
    {
        await WithServerSwitchAsync(false, async () =>
        {
            var response = await Client.GetAsync("/api/admin/corrections/export");

            response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
            await ContractErrors.AssertShapeAsync(response, "improve-transcription/error-improve-transcription-off.json");
        });
    }

    [Test]
    public async Task Export_WhenServerSwitchOffWithTheFake_ShouldAnswer409()
    {
        using var client = await ClientWithTwoLinesAsync();
        await WithServerSwitchAsync(false, async () =>
        {
            var response = await client.GetAsync("/api/admin/corrections/export");

            response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
            await ContractErrors.AssertShapeAsync(response, "improve-transcription/error-improve-transcription-off.json");
        });
    }

    [Test]
    public async Task AdminCorrections_WhenServerSwitchOffWithTheFake_ShouldHaveNoExport()
    {
        using var client = await ClientWithTwoLinesAsync();
        await WithServerSwitchAsync(false, async () =>
        {
            (await JsonOf(await client.GetAsync("/api/admin/corrections")))!["export"].ShouldBeNull();
        });
    }

    [Test]
    public void ManifestLine_WhenRoundTripped_ShouldMatchGolden()
    {
        var golden = Golden.Load("admin-corrections/export-manifest-line.json");

        var line = golden.Deserialize<ExportManifestLine>(CorrectionsExportWriter.JsonOptions);

        line.ShouldNotBeNull();
        var written = JsonSerializer.SerializeToNode(line, CorrectionsExportWriter.JsonOptions)!;
        ContractShape.AssertMatches(written, "admin-corrections/export-manifest-line.json");
        KeysOf(written).ShouldBe(KeysOf(golden));
        KeysOf(written["changes"]![0]).ShouldBe(KeysOf(golden["changes"]![0]));
        written["vocabulary_hints"]!.GetValue<bool>().ShouldBeFalse();
    }

    [Test]
    public void ManifestLine_WhenValuesAreUnknown_ShouldWriteNulls()
    {
        var line = new ExportManifestLine("audio/r0001-l0001.wav", 1, "", "r0001-l0001", "r0001", "p01", 1, 0, "x", null, null, [], null, null, "again", null, null, null, null, null, null);

        var written = JsonSerializer.SerializeToNode(line, CorrectionsExportWriter.JsonOptions)!.AsObject();

        written.Count.ShouldBe(21);
        written["clean_text"].ShouldBeNull();
        written.ContainsKey("cleanup_model").ShouldBeTrue();
    }

    [Test]
    public void Summary_WhenRoundTripped_ShouldMatchGolden()
    {
        var golden = Golden.Load("admin-corrections/export-summary.json");

        var summary = golden.Deserialize<ExportSummaryFile>(CorrectionsExportWriter.JsonOptions);

        summary.ShouldNotBeNull();
        var written = JsonSerializer.SerializeToNode(summary, CorrectionsExportWriter.JsonOptions)!;
        ContractShape.AssertMatches(written, "admin-corrections/export-summary.json");
        KeysOf(written).ShouldBe(KeysOf(golden));
        KeysOf(written["left_out"]![0]).ShouldBe(["reason", "lines"]);
    }

    [Test]
    public async Task AdminCorrections_WhenOn_ShouldHaveExportSummary()
    {
        var response = await Client.GetAsync("/api/admin/corrections?days=90");

        var export = (await JsonOf(response))!["export"]!.AsObject();
        export["lines"]!.GetValue<int>().ShouldBeGreaterThanOrEqualTo(0);
        export["summaryLabel"]!.GetValue<string>().ShouldContain("corrected line");
    }

    [Test]
    public async Task AdminCorrections_WhenOff_ShouldHaveNoExport()
    {
        await WithServerSwitchAsync(false, async () =>
        {
            var response = await Client.GetAsync("/api/admin/corrections?days=90");

            var body = (await JsonOf(response))!.AsObject();
            body.ContainsKey("export").ShouldBeTrue();
            body["export"].ShouldBeNull();
        });
    }

    // An admin client on a factory whose selection is the fake's two lines, cut from a real 10 s recording uploaded through that same
    // factory, so the zip holds their clips.
    private async Task<HttpClient> ClientWithTwoLinesAsync()
    {
        string? key = null;
        var factory = Factory.WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
        {
            services.RemoveAll<ICorrectionsExport>();
            services.AddScoped<ICorrectionsExport>(sp => new FakeCorrectionsExport(
                sp.GetRequiredService<AppDbContext>(),
                WithAudio(key!)));
        }));
        _factories.Add(factory);
        var client = ClientFor(factory, ADMIN_EMAIL);
        var id = await CreateAsync(client, NewRequest($"export-contract-{Guid.NewGuid():N}"));
        (await PutAudioAsync(client, id, TestWav.Tone(10), "audio/wav")).EnsureSuccessStatusCode();
        using var scope = factory.Services.CreateScope();
        key = await scope.ServiceProvider.GetRequiredService<AppDbContext>().Recordings.AsNoTracking().Where(r => r.Id == id).Select(r => r.AudioBlobKey!).SingleAsync();
        return client;
    }

    // The fake's selection with the recording's real blob key, and its first line filled in, as ContractShape wants every field present.
    private static ExportSelection WithAudio(string key)
    {
        var selection = FakeCorrectionsExport.TwoLines();
        var recording = selection.Recordings[0];
        var first = recording.Lines[0] with
        {
            CleanText = "We use kubectl daily.",
            Changes = [new ExportChange("misheard", "cube control", "kubectl", "cube control", "kubectl")],
            Run = new ExportRun("parakeet-tdt-0.6b-v3-int8", "2026.11", "upload", "Pixel 8", "1.9.0", "Android 16", false),
            CleanupMode = "light",
            CleanupModel = "deepseek-v4.1-flash",
        };
        return selection with { Recordings = [recording with { AudioBlobKey = key, Lines = [first, recording.Lines[1]] }] };
    }

    private static List<string> KeysOf(JsonNode? node) => node!.AsObject().Select(p => p.Key).ToList();
}
