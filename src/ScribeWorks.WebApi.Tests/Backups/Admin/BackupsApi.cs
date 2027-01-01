using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Backups.Data;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Recordings.Blobs;
using ScribeWorks.WebApi.Tests.Backups.Support;

namespace ScribeWorks.WebApi.Tests.Backups.Admin;

// What the admin tests share: a host with the real settings, and the requests they send to it.
internal static class BackupsApi
{
    public const string API = "/api/admin/backups";

    public const string SECRET = "plain-secret-key-value";

    // Nothing here is ever called: a save reaches neither.
    public const string ENDPOINT = "http://127.0.0.1:9000";

    public const string AUDIO_BUCKET = "audio-bucket";

    public static Task<BackupsTestHost> StartAsync(
        Dictionary<string, string?>? extraConfig = null, Action<IServiceCollection>? configureServices = null) =>
        BackupsTestHost.StartAsync(BackupParts.ConfigReader, extraConfig, configureServices);

    // Audio in a bucket as far as the settings can see, with the blob store still a folder so that start-up calls no S3.
    public static Task<BackupsTestHost> StartWithAudioInS3Async(string audioPrefix = "audio/") => StartAsync(
        new Dictionary<string, string?>
        {
            [BlobStoreSetup.S3_CONNECTION_SETTING] = $"serviceUrl={ENDPOINT};bucket={AUDIO_BUCKET};prefix={audioPrefix}",
        },
        services =>
        {
            services.RemoveAll<IBlobStore>();
            services.AddSingleton<IBlobStore>(provider => new FileBlobStore(provider.GetRequiredService<IConfiguration>()));
        });

    public static JsonObject Folder(BackupsTestHost host, string? passphrase = BackupsTestHost.PASSPHRASE) => new()
    {
        ["enabled"] = true,
        ["provider"] = "folder",
        ["forcePathStyle"] = false,
        ["folderPath"] = host.DestinationFolder,
        ["cron"] = "0 2 * * *",
        ["keepCount"] = 14,
        ["includeAudio"] = true,
        ["passphrase"] = passphrase,
    };

    public static JsonObject S3(string? secretKey = SECRET, string? passphrase = BackupsTestHost.PASSPHRASE) => new()
    {
        ["enabled"] = true,
        ["provider"] = "s3",
        ["bucket"] = "acme-backups",
        ["region"] = "us-east-1",
        ["endpointUrl"] = ENDPOINT,
        ["prefix"] = "scribeworks/",
        ["forcePathStyle"] = true,
        ["accessKeyId"] = "AKIA4EXAMPLE",
        ["secretKey"] = secretKey,
        ["cron"] = "0 2 * * *",
        ["keepCount"] = 14,
        ["includeAudio"] = true,
        ["passphrase"] = passphrase,
    };

    public static Task<HttpResponseMessage> PutAsync(BackupsTestHost host, JsonObject settings) =>
        host.Client.PutAsJsonAsync($"{API}/settings", settings);

    public static async Task<JsonNode> SaveAsync(BackupsTestHost host, JsonObject settings)
    {
        var response = await PutAsync(host, settings);
        var body = await response.Content.ReadAsStringAsync();
        response.StatusCode.ShouldBe(HttpStatusCode.OK, body);
        return JsonNode.Parse(body)!;
    }

    public static async Task<JsonNode> PageAsync(BackupsTestHost host) => (await host.Client.GetFromJsonAsync<JsonNode>(API))!;

    // The field a 400 names.
    public static async Task<string> RefusedFieldAsync(HttpResponseMessage response)
    {
        var body = await response.Content.ReadAsStringAsync();
        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest, body);
        return JsonNode.Parse(body)!["field"]!.GetValue<string>();
    }

    public static async Task<BackupSettingsRow> RowAsync(BackupsTestHost host)
    {
        using var scope = host.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().BackupSettings.AsNoTracking().SingleAsync();
    }

    public static async Task ChangeRowAsync(BackupsTestHost host, Action<BackupSettingsRow> change)
    {
        using var scope = host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        change(await db.BackupSettings.SingleAsync());
        await db.SaveChangesAsync();
    }
}
