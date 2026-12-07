using System.Net;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Tests.Ai.Api;
using ScribeWorks.WebApi.Tests.Ai.Kit;

namespace ScribeWorks.WebApi.Tests.Ai.Usage;

[TestFixture]
public class ReportTests : AiApiFixture
{
    private const string MEMBER = "usage-report-member@example.test";
    private const string ADMIN_NAME = "admin";
    private const string MEMBER_NAME = "usage-report-member";
    private int _next;
    private Guid _provider;
    private HttpClient _member = null!;

    [OneTimeSetUp]
    public async Task CreateMember()
    {
        _member = ClientFor(await TestUsers.ApprovedAsync(MEMBER));
        _provider = (await Ai.ProviderAsync()).Id;
    }

    [OneTimeTearDown]
    public void DisposeMember() => _member.Dispose();

    [Test]
    public async Task Admin_ShouldSumByTaskAndPerson()
    {
        var mine = await RecordingAsync(Client);
        var theirs = await RecordingAsync(_member);
        var day = UsageTestData.On(2025, 3, 10);
        await UsageTestData.CallAsync(Ai, _provider, mine, day, input: 1000, output: 200, cost: 0.5m);
        await UsageTestData.CallAsync(Ai, _provider, theirs, day, input: 3000, output: 300, cost: 0.25m);
        await UsageTestData.CallAsync(Ai, _provider, mine, day, LlmTask.Cleanup, input: 2000, output: 2000, cost: 0m, where: ModelWhere.Local);

        var view = await GetAsync(Client, "2025-03");

        view["scope"]!.GetValue<string>().ShouldBe("server");
        var summary = Row(view["byTask"], "Summary");
        summary["tokensLabel"]!.GetValue<string>().ShouldBe("4,500");
        summary["costLabel"]!.GetValue<string>().ShouldBe("$0.750");
        var cleanup = Row(view["byTask"], "Clean-up");
        cleanup["tokensLabel"]!.GetValue<string>().ShouldBe("4,000");
        cleanup["costLabel"]!.GetValue<string>().ShouldBe("free");
        cleanup["where"]!.GetValue<string>().ShouldBe("local");
        var people = view["byPerson"]!.AsArray();
        people.Count.ShouldBe(2);
        people[0]!["name"]!.GetValue<string>().ShouldBe(ADMIN_NAME);
        people[0]!["recordings"]!.GetValue<int>().ShouldBe(1);
        people[0]!["tokensLabel"]!.GetValue<string>().ShouldBe("5,200");
        people[0]!["costLabel"]!.GetValue<string>().ShouldBe("$0.500");
        people[1]!["name"]!.GetValue<string>().ShouldBe(MEMBER_NAME);
        people[1]!["costLabel"]!.GetValue<string>().ShouldBe("$0.250");
        Card(view, "Cost on the server's keys")["value"]!.GetValue<string>().ShouldBe("$0.750");
        Card(view, "Tokens")["value"]!.GetValue<string>().ShouldBe("8,500");
        Card(view, "Ran locally")["value"]!.GetValue<string>().ShouldBe("47%");
        Card(view, "Recordings processed")["value"]!.GetValue<string>().ShouldBe("2");
    }

    [Test]
    public async Task Member_ShouldSeeOnlyOwnRecordings()
    {
        var mine = await RecordingAsync(_member);
        var theirs = await RecordingAsync(Client);
        var day = UsageTestData.On(2025, 4, 10);
        await UsageTestData.CallAsync(Ai, _provider, mine, day, input: 1000, output: 200, cost: 0.25m);
        await UsageTestData.CallAsync(Ai, _provider, theirs, day, input: 50_000, output: 5000, cost: 9m);
        await UsageTestData.CallAsync(Ai, _provider, theirs, day, kind: LlmCallKind.Test, input: 700, output: 0, cost: 4m);

        var view = await GetAsync(_member, "2025-04");

        view["scope"]!.GetValue<string>().ShouldBe("mine");
        view["byPerson"]!.AsArray().ShouldBeEmpty();
        Card(view, "Cost on your recordings")["value"]!.GetValue<string>().ShouldBe("$0.250");
        Card(view, "Tokens")["value"]!.GetValue<string>().ShouldBe("1,200");
        Card(view, "Recordings processed")["value"]!.GetValue<string>().ShouldBe("1");
        Row(view["byTask"], "Summary")["costLabel"]!.GetValue<string>().ShouldBe("$0.250");
        Row(view["byTask"], "Tests and regenerates")["tokensLabel"]!.GetValue<string>().ShouldBe("0");
        Selected(view)["costLabel"]!.GetValue<string>().ShouldBe("$0.250");
    }

    [Test]
    public async Task Months_ShouldScaleBarsToTheLargest()
    {
        var recording = await RecordingAsync(Client);
        await UsageTestData.CallAsync(Ai, _provider, recording, UsageTestData.On(2025, 6, 3), cost: 100m);
        await UsageTestData.CallAsync(Ai, _provider, recording, UsageTestData.On(2025, 7, 3), cost: 400m);
        await UsageTestData.CallAsync(Ai, _provider, recording, UsageTestData.On(2025, 8, 3), cost: 200m);

        var view = await GetAsync(Client, "2025-08");

        var months = view["months"]!.AsArray();
        months.Count.ShouldBe(12);
        months[months.Count - 1]!["month"]!.GetValue<string>().ShouldBe("2026-01");
        Month(months, "2025-06")["barPct"]!.GetValue<int>().ShouldBe(25);
        Month(months, "2025-07")["barPct"]!.GetValue<int>().ShouldBe(100);
        Month(months, "2025-08")["barPct"]!.GetValue<int>().ShouldBe(50);
        Month(months, "2025-08")["selected"]!.GetValue<bool>().ShouldBeTrue();
        Month(months, "2025-08")["label"]!.GetValue<string>().ShouldBe("Aug 2025");
    }

    [Test]
    public async Task TestsAndRegenerates_ShouldBeTheirOwnRow()
    {
        var recording = await RecordingAsync(Client);
        var day = UsageTestData.On(2025, 5, 10);
        await UsageTestData.CallAsync(Ai, _provider, recording, day, input: 1000, output: 0, cost: 1m);
        await UsageTestData.CallAsync(Ai, _provider, recording, day, kind: LlmCallKind.Regenerate, input: 2000, output: 0, cost: 2m);
        await UsageTestData.CallAsync(Ai, _provider, recording, day, kind: LlmCallKind.Test, input: 3000, output: 0, cost: 3m);

        var view = await GetAsync(Client, "2025-05");

        var tests = Row(view["byTask"], "Tests and regenerates");
        tests["tokensLabel"]!.GetValue<string>().ShouldBe("5,000");
        tests["costLabel"]!.GetValue<string>().ShouldBe("$5.00");
        tests["detail"]!.GetValue<string>().ShouldBe("Any model");
        var summary = Row(view["byTask"], "Summary");
        summary["tokensLabel"]!.GetValue<string>().ShouldBe("1,000");
        summary["costLabel"]!.GetValue<string>().ShouldBe("$1.00");
    }

    [Test]
    public async Task EmptyMonth_ShouldShowZeros()
    {
        var view = await GetAsync(Client, "2023-02");

        view["monthLabel"]!.GetValue<string>().ShouldBe("Feb 2023");
        Card(view, "Cost on the server's keys")["value"]!.GetValue<string>().ShouldBe("$0.00");
        Card(view, "Tokens")["value"]!.GetValue<string>().ShouldBe("0");
        Card(view, "Ran locally")["value"]!.GetValue<string>().ShouldBe("0%");
        Card(view, "Recordings processed")["value"]!.GetValue<string>().ShouldBe("0");
        view["byTask"]!.AsArray().ShouldAllBe(row => row!["tokensLabel"]!.GetValue<string>() == "0" && row["costLabel"]!.GetValue<string>() == "$0.00");
        view["byPerson"]!.AsArray().ShouldBeEmpty();
        view["months"]!.AsArray().ShouldAllBe(m => m!["barPct"]!.GetValue<int>() >= 0);
    }

    [Test]
    public async Task Get_WhenPastMonthSelected_ShouldShowLaterMonthsTotals()
    {
        var recording = await RecordingAsync(Client);
        await UsageTestData.CallAsync(Ai, _provider, recording, UsageTestData.On(2024, 10, 3), cost: 5000m);
        await UsageTestData.CallAsync(Ai, _provider, recording, UsageTestData.On(2024, 12, 3), cost: 10_000m);

        var view = await GetAsync(Client, "2024-10");

        var months = view["months"]!.AsArray();
        Month(months, "2024-12")["costLabel"]!.GetValue<string>().ShouldBe("$10000.00");
        Month(months, "2024-12")["barPct"]!.GetValue<int>().ShouldBe(100);
        Month(months, "2024-10")["barPct"]!.GetValue<int>().ShouldBe(50);
    }

    [Test]
    public async Task Get_WhenSelectedOverAYearAgo_ShouldIncludeIt()
    {
        var recording = await RecordingAsync(Client);
        await UsageTestData.CallAsync(Ai, _provider, recording, UsageTestData.On(2022, 6, 10), input: 1000, output: 0, cost: 2m);

        var view = await GetAsync(Client, "2022-06");

        view["months"]!.AsArray().Count.ShouldBe(12);
        Selected(view)["month"]!.GetValue<string>().ShouldBe("2022-06");
        Selected(view)["costLabel"]!.GetValue<string>().ShouldBe("$2.00");
        Card(view, "Tokens")["value"]!.GetValue<string>().ShouldBe("1,000");
    }

    [Test]
    public async Task Admin_WhenOnlyATestCallOnAMembersRecording_ShouldCountItForTheAdminNotTheRecording()
    {
        var theirs = await RecordingAsync(_member);
        var mine = await RecordingAsync(Client);
        using var scope = Factory.Services.CreateScope();
        var admin = (await scope.ServiceProvider.GetRequiredService<AppDbContext>().Recordings.AsNoTracking().SingleAsync(r => r.Id == mine)).UserId;
        await UsageTestData.CallAsync(Ai, _provider, theirs, UsageTestData.On(2024, 9, 10), kind: LlmCallKind.Test, input: 500, output: 0, cost: 1m, userId: admin);

        var view = await GetAsync(Client, "2024-09");

        Card(view, "Recordings processed")["value"]!.GetValue<string>().ShouldBe("0");
        var people = view["byPerson"]!.AsArray();
        people.Count.ShouldBe(1);
        people[0]!["name"]!.GetValue<string>().ShouldBe(ADMIN_NAME);
        people[0]!["recordings"]!.GetValue<int>().ShouldBe(0);
        people[0]!["costLabel"]!.GetValue<string>().ShouldBe("$1.00");
    }

    [Test]
    public async Task Get_WhenMonthIsNotAMonth_ShouldReturnBadRequest()
    {
        var response = await Client.GetAsync("/api/settings/usage?month=December");

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    private async Task<Guid> RecordingAsync(HttpClient owner)
        => await AiApiTestData.CreateRecordingAsync(owner, $"usage-report-{Interlocked.Increment(ref _next)}");

    private static async Task<JsonNode> GetAsync(HttpClient client, string month)
    {
        var response = await client.GetAsync($"/api/settings/usage?month={month}");
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        return (await AiApiTestData.JsonOf(response))!;
    }

    private static JsonNode Row(JsonNode? rows, string label) => rows!.AsArray().Single(r => r!["label"]!.GetValue<string>() == label)!;

    private static JsonNode Card(JsonNode view, string title) => view["cards"]!.AsArray().Single(c => c!["title"]!.GetValue<string>() == title)!;

    private static JsonNode Month(JsonArray months, string month) => months.Single(m => m!["month"]!.GetValue<string>() == month)!;

    private static JsonNode Selected(JsonNode view) => view["months"]!.AsArray().Single(m => m!["selected"]!.GetValue<bool>())!;
}
