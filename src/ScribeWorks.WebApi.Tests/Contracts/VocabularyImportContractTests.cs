using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Vocabulary;
using ScribeWorks.WebApi.Features.Vocabulary.Contracts;
using ScribeWorks.WebApi.Tests.Cleanup;

namespace ScribeWorks.WebApi.Tests.Contracts;

// C-V5 and C-V6 against the real import and export: shapes from the goldens, guards, and the export's lines.
[TestFixture]
public class VocabularyImportContractTests : CleanupFixture
{
    private const string IMPORT = "/api/vocabulary/import";

    [Test]
    public async Task ImportPreview_ShouldMatchThePreviewGolden()
    {
        var response = await Client.PostAsJsonAsync($"{IMPORT}/preview", Golden.Load("vocabulary/import-request.json"));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await response.Content.ReadFromJsonAsync<JsonNode>(), "vocabulary/import-preview.json");
    }

    [Test]
    public async Task ImportPreview_WhenCsvIsTooLarge_ShouldReturnAFieldError()
    {
        var csv = "write_as,heard_as,note\n" + new string('a', VocabularyGuards.MAX_CSV_BYTES);

        var response = await Client.PostAsJsonAsync($"{IMPORT}/preview", new { list = "server", csv });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        await ContractErrors.AssertShapeAsync(response, "vocabulary/error-field.json", "csv");
    }

    [Test]
    public async Task ImportPreview_WhenCsvHasTooManyRows_ShouldReturnAFieldError()
    {
        var csv = new StringBuilder("write_as,heard_as,note\n");
        for (var i = 0; i <= VocabularyGuards.MAX_CSV_ROWS; i++)
        {
            csv.Append("w").Append(i).Append(",,\n");
        }

        var response = await Client.PostAsJsonAsync($"{IMPORT}/preview", new { list = "server", csv = csv.ToString() });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        await ContractErrors.AssertShapeAsync(response, "vocabulary/error-field.json", "csv");
    }

    [Test]
    public async Task ImportPreview_WhenCsvHasExactlyTheMostRows_ShouldBeAccepted()
    {
        var csv = new StringBuilder("write_as,heard_as,note\n");
        for (var i = 0; i < VocabularyGuards.MAX_CSV_ROWS; i++)
        {
            csv.Append("w").Append(i).Append(",,\n");
        }

        var response = await Client.PostAsJsonAsync($"{IMPORT}/preview", new { list = "server", csv = csv.ToString() });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task ImportPreview_WhenCsvIsEmpty_ShouldReturnAFieldError()
    {
        var response = await Client.PostAsJsonAsync($"{IMPORT}/preview", new { list = "mine", csv = "" });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        await ContractErrors.AssertShapeAsync(response, "vocabulary/error-field.json", "csv");
    }

    [Test]
    public async Task Import_WhenMemberImportsIntoTheServerList_ShouldReturn403()
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("vocab-import-member@example.test"));

        var preview = await member.PostAsJsonAsync($"{IMPORT}/preview", Golden.Load("vocabulary/import-request.json"));
        var import = await member.PostAsJsonAsync(IMPORT, Golden.Load("vocabulary/import-request.json"));

        preview.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        await ContractErrors.AssertShapeAsync(preview, "vocabulary/error-forbidden.json");
        import.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        await ContractErrors.AssertShapeAsync(import, "vocabulary/error-forbidden.json");
    }

    [Test]
    public async Task Import_WhenMemberImportsIntoTheirOwnList_ShouldMatchTheResultGolden()
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("vocab-import-own@example.test"));
        var request = Golden.Load("vocabulary/import-request.json");
        request["list"] = "mine";

        var response = await member.PostAsJsonAsync(IMPORT, request);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await response.Content.ReadFromJsonAsync<JsonNode>(), "vocabulary/import-result.json");
    }

    // The golden lists kubectl, MinIO, Grafana Loki, which is not write-as order, and the brief orders an export by write-as. So the
    // header and the set of lines are compared with the golden here; Export_ShouldListTermsByWriteAs holds the order.
    [Test]
    public async Task Export_ShouldMatchTheCsvGolden()
    {
        await Seed.ClearVocabularyAsync();
        var me = await Seed.UserIdAsync(ADMIN_EMAIL);
        await Seed.TermAsync(me, "kubectl", ["cube control"]);
        await Seed.TermAsync(me, "MinIO", ["min io", "mini o"], "Our object store");
        await Seed.TermAsync(me, "Grafana Loki");

        var response = await Client.GetAsync($"{IMPORT.Replace("import", "export")}?list=mine");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        response.Content.Headers.ContentType!.MediaType.ShouldBe("text/csv");
        var body = await response.Content.ReadAsStringAsync();
        body.ShouldEndWith("\n");
        var golden = Golden.LoadText("vocabulary/export.csv").TrimEnd('\n').Split('\n');
        var lines = body.TrimEnd('\n').Split('\n');
        lines[0].ShouldBe(golden[0]);
        lines.Skip(1).Order().ShouldBe(golden.Skip(1).Order());
    }

    [Test]
    public async Task Export_WhenListIsUnknown_ShouldReturnAFieldError()
    {
        var response = await Client.GetAsync("/api/vocabulary/export?list=nobody");

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        await ContractErrors.AssertShapeAsync(response, "vocabulary/error-field.json", "list");
    }

    [Test]
    public void Goldens_WhenRoundTripped_ShouldMatchTheirViews()
    {
        ContractErrors.RoundTrip<ImportPreviewView>("vocabulary/import-preview.json").ShouldNotBeNull();
        ContractErrors.RoundTrip<ImportResultView>("vocabulary/import-result.json").ShouldNotBeNull();
        ContractErrors.RoundTrip<ImportRequest>("vocabulary/import-request.json").ShouldNotBeNull();
    }
}
