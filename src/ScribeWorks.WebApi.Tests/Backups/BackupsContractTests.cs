using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Backups.Contracts;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Tests.Backups.Support;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Backups;

// K7: the goldens in src/contracts/backups/, against the records and the routes.
[TestFixture]
public class BackupsContractTests : ApiTestFixture
{
    private const string API = "/api/admin/backups";

    // A server nobody has set up leaves the fields that depend on settings null or empty, which match anything, so these shapes
    // hold for any state the routes can answer with.
    private const string PAGE_SHAPE = "backups/page-not-set-up.json";

    private static readonly Dictionary<string, Type> RECORDS = new()
    {
        ["page.json"] = typeof(BackupsPageView),
        ["page-not-set-up.json"] = typeof(BackupsPageView),
        ["page-running.json"] = typeof(BackupsPageView),
        ["page-s3-audio-failed.json"] = typeof(BackupsPageView),
        ["page-unreadable.json"] = typeof(BackupsPageView),
        ["preview.json"] = typeof(BackupScheduleView),
        ["preview-refused.json"] = typeof(BackupScheduleView),
        ["settings-request.json"] = typeof(BackupSettingsRequest),
        ["settings-request-s3.json"] = typeof(BackupSettingsRequest),
        ["test-request.json"] = typeof(BackupTestRequest),
        ["test-ok.json"] = typeof(BackupTestView),
        ["test-failed.json"] = typeof(BackupTestView),
        ["error-busy.json"] = typeof(ErrorResponse),
        ["error-field.json"] = typeof(ErrorResponse),
    };

    private static IEnumerable<string> Goldens => RECORDS.Keys;

    [TestCaseSource(nameof(Goldens))]
    public void Golden_WhenReadIntoItsRecord_ShouldBeWrittenBackTheSame(string file)
    {
        var golden = Golden.Load($"backups/{file}");

        var record = golden.Deserialize(RECORDS[file], JsonSerializerOptions.Web);

        var written = JsonSerializer.SerializeToNode(record, RECORDS[file], JsonSerializerOptions.Web);
        JsonNode.DeepEquals(golden, written).ShouldBeTrue(written?.ToJsonString());
    }

    [Test]
    public void Goldens_WhenTheFolderIsListed_ShouldEachHaveARecord()
    {
        var folder = new DirectoryInfo(AppContext.BaseDirectory);
        while (!Directory.Exists(Path.Combine(folder.FullName, "contracts", "backups")))
        {
            folder = folder.Parent!;
        }

        var files = Directory.GetFiles(Path.Combine(folder.FullName, "contracts", "backups")).Select(Path.GetFileName);

        files.ShouldBe(RECORDS.Keys, ignoreOrder: true);
    }

    [Test]
    public async Task Page_WhenAdminAsks_ShouldAnswerInTheGoldenShape()
    {
        var response = await Client.GetAsync(API);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await response.Content.ReadFromJsonAsync<JsonNode>(), PAGE_SHAPE);
    }

    // On a host of its own: the settings are the ones the test saves, and the run log and the database are doubles, so a run
    // is accepted whatever else has run.
    [Test]
    public async Task SaveTestAndRun_WhenAdminAsks_ShouldAnswerInTheGoldenShapes()
    {
        using var host = await BackupsTestHost.StartAsync(BackupParts.ConfigReader);
        var settings = Golden.Load("backups/settings-request.json");
        settings["folderPath"] = host.DestinationFolder;
        var test = Golden.Load("backups/test-request.json");
        test["provider"] = "folder";
        test["folderPath"] = host.DestinationFolder;

        var saved = await host.Client.PutAsJsonAsync($"{API}/settings", settings);
        var tested = await host.Client.PostAsJsonAsync($"{API}/test", test);
        var run = await host.Client.PostAsync($"{API}/run", null);
        await host.WaitUntilIdleAsync();

        saved.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await saved.Content.ReadFromJsonAsync<JsonNode>(), PAGE_SHAPE);
        tested.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await tested.Content.ReadFromJsonAsync<JsonNode>(), "backups/test-ok.json");
        run.StatusCode.ShouldBe(HttpStatusCode.Accepted);
        ContractShape.AssertMatches(await run.Content.ReadFromJsonAsync<JsonNode>(), PAGE_SHAPE);
    }

    [Test]
    public async Task SchedulePreview_WhenAdminAsks_ShouldAnswerInTheGoldenShape()
    {
        var response = await Client.GetAsync($"{API}/schedule-preview?cron={Uri.EscapeDataString("0 2 * * *")}");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await response.Content.ReadFromJsonAsync<JsonNode>(), "backups/preview.json");
    }
}
