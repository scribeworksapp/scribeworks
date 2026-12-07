using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Tests.Cleanup;

namespace ScribeWorks.WebApi.Tests.Vocabulary.Import;

[TestFixture]
public class VocabularyImportTests : CleanupFixture
{
    protected override bool RunsCleanupWorker => false;

    private const string IMPORT = "/api/vocabulary/import";
    private const string HEADER = "write_as,heard_as,note\n";

    private Guid _me;

    [SetUp]
    public async Task ClearAndFindMe()
    {
        await Seed.ClearVocabularyAsync();
        _me = await Seed.UserIdAsync(ADMIN_EMAIL);
    }

    private static object Body(string csv, string list = "mine") => new { list, csv };

    private async Task<JsonNode> PostAsync(string path, string csv, string list = "mine", HttpClient? client = null)
    {
        var response = await (client ?? Client).PostAsJsonAsync(path, Body(csv, list));
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        return (await response.Content.ReadFromJsonAsync<JsonNode>())!;
    }

    private async Task<(int Terms, int Forms)> CountsAsync()
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return (await db.VocabularyTerms.CountAsync(), await db.VocabularyHeardAs.CountAsync());
    }

    private async Task<string> ExportAsync(string list = "mine", HttpClient? client = null) =>
        await (client ?? Client).GetStringAsync($"/api/vocabulary/export?list={list}");

    [Test]
    public async Task ImportPreview_ShouldWriteNothing()
    {
        var preview = await PostAsync($"{IMPORT}/preview", HEADER + "Northwind,north wind,\nHalyard,hallyard|hal yard,\n");

        preview["importCount"]!.GetValue<int>().ShouldBe(2);
        (await CountsAsync()).ShouldBe((0, 0));
    }

    [Test]
    public async Task ImportPreview_ShouldJudgeEachRow()
    {
        await Seed.TermAsync(_me, "Halyard", ["hallyard"]);
        await Seed.TermAsync(_me, "S3", ["s three"]);

        var preview = await PostAsync($"{IMPORT}/preview",
            HEADER + "Northwind,north wind,\nhalyard,hallyard|hal yard,\nTomasz,thomas,\nS3,S Three,\n,grafana,\nTwice,t,\nTwice,t,\n");

        var rows = preview["rows"]!.AsArray();
        rows.Select(r => r!["outcome"]!.GetValue<string>()).ShouldBe(["new", "addsHeardAs", "new", "skipped", "problem", "new", "skipped"]);
        rows.Select(r => r!["rowNumber"]!.GetValue<int>()).ShouldBe([2, 3, 4, 5, 6, 7, 8]);
        rows[1]!["outcomeLabel"]!.GetValue<string>().ShouldBe("Adds 1 heard-as");
        rows[2]!["outcomeLabel"]!.GetValue<string>().ShouldBe("New · common word");
        rows[2]!["commonWord"]!.GetValue<bool>().ShouldBeTrue();
        rows[3]!["outcomeLabel"]!.GetValue<string>().ShouldBe("Skipped · already there");
        rows[4]!["outcomeLabel"]!.GetValue<string>().ShouldBe("Row 6 · no write-as");
        preview["summaryLabel"]!.GetValue<string>().ShouldBe("3 new · 1 adds heard-as forms · 2 skipped · 1 problem.");
        preview["importCount"]!.GetValue<int>().ShouldBe(4);
    }

    [Test]
    public async Task ImportPreview_WhenARowHasBadQuoting_ShouldReportItAsAProblemWithItsRowNumber()
    {
        var preview = await PostAsync($"{IMPORT}/preview", HEADER + "Good,good form,\nBad \"quote,x,\nAlso good,also,\n");

        var rows = preview["rows"]!.AsArray();
        rows.Count.ShouldBe(3);
        rows[1]!["outcome"]!.GetValue<string>().ShouldBe("problem");
        rows[1]!["rowNumber"]!.GetValue<int>().ShouldBe(3);
        rows[1]!["outcomeLabel"]!.GetValue<string>().ShouldBe("Row 3 · bad quoting");
        rows[2]!["outcome"]!.GetValue<string>().ShouldBe("new");
    }

    [Test]
    public async Task ImportPreview_WhenARecordSpansLines_ShouldNumberLaterRowsByFileLine()
    {
        var preview = await PostAsync($"{IMPORT}/preview", HEADER + "First,one,\"a note\nover two lines\"\nSecond,two,\n");

        preview["rows"]!.AsArray().Select(r => r!["rowNumber"]!.GetValue<int>()).ShouldBe([2, 4]);
    }

    [Test]
    public async Task ImportPreview_WhenTheHeaderIsMissing_ShouldReturnAFieldError()
    {
        var response = await Client.PostAsJsonAsync($"{IMPORT}/preview", Body("Northwind,north wind,\n"));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadFromJsonAsync<JsonNode>())!["field"]!.GetValue<string>().ShouldBe("csv");
    }

    [Test]
    public async Task Import_WhenTheFileHasABomAndWindowsLineEnds_ShouldReadIt()
    {
        var result = await PostAsync(IMPORT, "﻿write_as,heard_as,note\r\nNorthwind,north wind,\"Customer, big\"\r\n");

        result["added"]!.GetValue<int>().ShouldBe(1);
        (await ExportAsync()).ShouldBe("write_as,heard_as,note\nNorthwind,north wind,\"Customer, big\"\n");
    }

    [Test]
    public async Task Import_WhenWriteAsExists_ShouldAddOnlyNewHeardAsForms()
    {
        var id = await Seed.TermAsync(_me, "Halyard", ["hallyard"], "Keep this note");

        var result = await PostAsync(IMPORT, HEADER + "HALYARD,hallyard|hal yard,Other note\n");

        result["added"]!.GetValue<int>().ShouldBe(0);
        result["addedHeardAs"]!.GetValue<int>().ShouldBe(1);
        (await ExportAsync()).ShouldBe("write_as,heard_as,note\nHalyard,hal yard|hallyard,Keep this note\n");
        (await CountsAsync()).Terms.ShouldBe(1);
        id.ShouldNotBe(Guid.Empty);
    }

    [Test]
    public async Task Import_ShouldNotQueueAnyCleanup()
    {
        var person = await TestUsers.ApprovedAsync("import-quiet@example.test");
        await Seed.SetAutoAsync(person, false);
        using var client = ClientFor(person);
        var recording = await UploadAsync(client, "please run cube control now");

        var result = await PostAsync(IMPORT, HEADER + "kubectl,cube control,\n", client: client);

        result["affected"]!["count"]!.GetValue<int>().ShouldBe(1);
        result["affected"]!["recordingIds"]!.AsArray().Select(i => i!.GetValue<Guid>()).ShouldBe([recording]);
        result["affected"]!["label"]!.GetValue<string>().ShouldBe("1 recording says “cube control”");
        (await Seed.ReadAsync(recording)).ShouldBeNull();
    }

    [Test]
    public async Task Import_WhenMemberImportsIntoServerList_ShouldReturn403()
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("import-member-403@example.test"));

        var response = await member.PostAsJsonAsync(IMPORT, Body(HEADER + "Northwind,north wind,\n", "server"));

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await CountsAsync()).ShouldBe((0, 0));
    }

    [Test]
    public async Task Import_WhenAdminImportsIntoServerList_ShouldLeaveTheirOwnListAlone()
    {
        await PostAsync(IMPORT, HEADER + "Northwind,north wind,\n", "server");

        (await ExportAsync("server")).ShouldBe("write_as,heard_as,note\nNorthwind,north wind,\n");
        (await ExportAsync("mine")).ShouldBe("write_as,heard_as,note\n");
    }

    [Test]
    public async Task Export_ShouldListTermsByWriteAs()
    {
        await Seed.TermAsync(_me, "MinIO", ["mini o", "min io"]);
        await Seed.TermAsync(_me, "kubectl", ["cube control"]);
        await Seed.TermAsync(_me, "Grafana Loki");

        (await ExportAsync()).ShouldBe("write_as,heard_as,note\nGrafana Loki,,\nkubectl,cube control,\nMinIO,min io|mini o,\n");
    }

    [Test]
    public async Task Export_ThenImport_ShouldRoundTripTheList()
    {
        await Seed.TermAsync(_me, "MinIO", ["min io", "mini o"], "Our \"object\" store, S3-like\nsecond line");
        await Seed.TermAsync(_me, "kubectl", ["cube control"]);
        await Seed.TermAsync(_me, "Grafana Loki");
        var exported = await ExportAsync();
        using var other = ClientFor(await TestUsers.ApprovedAsync("round-trip@example.test"));

        var result = await PostAsync(IMPORT, exported, client: other);

        result["added"]!.GetValue<int>().ShouldBe(3);
        (await ExportAsync(client: other)).ShouldBe(exported);
    }
}
