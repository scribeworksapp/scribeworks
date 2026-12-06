using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Tests.Summaries;
using ScribeWorks.WebApi.Tests.Summaries.Api;

namespace ScribeWorks.WebApi.Tests.Recordings;

// The recordings list's summary filter and its search over the current summary text. The queue is a double, so rows exist only where a test seeds them.
[TestFixture]
public class ListSummaryFilterTests : SummaryApiFixture
{
    private const string FRUIT = "## Overview\nThe team agreed to buy pomegranates.\n";
    private const string OLD_TEXT = "## Overview\nAn earlier draft about kumquats.\n";

    private Guid _has;
    private Guid _hasRegenerating;
    private Guid _failed;
    private Guid _noRow;
    private Guid _queued;

    [SetUp]
    public async Task SeedRecordings()
    {
        // The rows are only read, so they are seeded once for the fixture (a repeat create would return the same recording).
        if (_has != Guid.Empty)
        {
            return;
        }

        var run = Guid.NewGuid().ToString("N");
        _has = await ReadyAsync($"has-{run}", new SpecVersion(OLD_TEXT), new SpecVersion(FRUIT));
        _hasRegenerating = await CreateAsync(Client, $"regen-{run}");
        await Seed.SummaryAsync(_hasRegenerating, new SummarySpec { State = SummaryState.Summarising, TemplateName = "Meeting", Versions = [new SpecVersion(MARKDOWN)] });
        _failed = await CreateAsync(Client, $"failed-{run}");
        await Seed.SummaryAsync(_failed, new SummarySpec { State = SummaryState.Failed, Error = "The model said no.", Versions = [new SpecVersion(MARKDOWN)] });
        _noRow = await CreateAsync(Client, $"no-row-{run}");
        _queued = await CreateAsync(Client, $"queued-{run}");
        await Seed.SummaryAsync(_queued, new SummarySpec { State = SummaryState.Queued, Position = 1 });
    }

    [Test]
    public async Task List_WhenFilterNone_ShouldShowOnlyRecordingsWithoutSummary()
    {
        var ids = await IdsAsync("?summary=none");

        ids.ShouldBe([_noRow, _queued], ignoreOrder: true);
    }

    [Test]
    public async Task List_WhenFilterHas_ShouldShowCurrentSummariesEvenWhileRegenerating()
    {
        (await IdsAsync("?summary=has")).ShouldBe([_has, _hasRegenerating], ignoreOrder: true);
    }

    [Test]
    public async Task List_WhenFilterFailed_ShouldShowOnlyFailed()
    {
        (await IdsAsync("?summary=failed")).ShouldBe([_failed]);
    }

    [Test]
    public async Task List_WhenFilterAnyOrMissing_ShouldShowEverything()
    {
        (await IdsAsync("?summary=any")).Count.ShouldBe(5);
        (await IdsAsync("")).Count.ShouldBe(5);
    }

    [Test]
    public async Task List_WhenQueryMatchesSummary_ShouldFind()
    {
        (await IdsAsync("?q=pomegranates")).ShouldBe([_has]);
    }

    [Test]
    public async Task List_WhenQueryMatchesOnlyAnOlderVersion_ShouldNotFind()
    {
        (await IdsAsync("?q=kumquats")).ShouldBeEmpty();
    }

    [Test]
    public async Task List_WhenQueryAndFilter_ShouldApplyBoth()
    {
        (await IdsAsync("?q=pomegranates&summary=failed")).ShouldBeEmpty();
        (await IdsAsync("?q=pomegranates&summary=has")).ShouldBe([_has]);
    }

    [Test]
    public async Task List_WhenSummaryFilterUnknown_Should400()
    {
        (await Client.GetAsync("/api/recordings?summary=maybe")).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    private async Task<List<Guid>> IdsAsync(string query)
    {
        var response = await Client.GetAsync($"/api/recordings{query}");
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = (await response.Content.ReadFromJsonAsync<JsonNode>())!;
        return body["rows"]!.AsArray().Select(r => r!["id"]!.GetValue<Guid>()).ToList();
    }
}
