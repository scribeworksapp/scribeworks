using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Vocabulary.Contracts;
using ScribeWorks.WebApi.Tests.Cleanup;

namespace ScribeWorks.WebApi.Tests.Vocabulary.Api;

// The vocabulary service through HTTP: lists, edits, the affected search, re-clean and the phone list.
[TestFixture]
public class VocabularyApiTests : CleanupFixture
{
    protected override bool RunsCleanupWorker => false;

    private const string VOCABULARY = "/api/vocabulary";

    [SetUp]
    public async Task EmptyVocabularyAndTurnOffAutoCleanUp()
    {
        await Seed.ClearVocabularyAsync();
        // An upload is queued for clean-up when auto is on, and a recording already queued is not queued again.
        await Seed.SetAutoAsync(ADMIN_EMAIL, false);
    }

    private static object Add(string writeAs, string[] heardAs, string list = "mine", Guid[]? cleanUp = null) =>
        new { list, writeAs, heardAs, note = (string?)null, source = "typed", cleanUpRecordingIds = cleanUp ?? [] };

    [Test]
    public async Task AddTerm_WhenSameWriteAsExists_ShouldAddHeardAsFormsToIt()
    {
        (await Client.PostAsJsonAsync(VOCABULARY, Add("kubectl", ["cube control"]))).EnsureSuccessStatusCode();

        var second = await Client.PostAsJsonAsync(VOCABULARY, Add("Kubectl", ["cube cuttle"]));

        second.StatusCode.ShouldBe(HttpStatusCode.Created);
        var page = (await Client.GetFromJsonAsync<VocabularyPageView>($"{VOCABULARY}?list=mine"))!;
        page.Rows.Count.ShouldBe(1);
        page.Rows[0].HeardAs.ShouldBe(["cube control", "cube cuttle"], ignoreOrder: true);
        page.Counts.Mine.ShouldBe(1);
    }

    [Test]
    public async Task AddTerm_WithCleanUpIds_ShouldQueueOnlyTheCallersRecordings()
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("vocab-api-queue@example.test"));
        var mine = await UploadAsync(text: "cube control is broken");
        var theirs = await UploadAsync(member, "cube control is theirs");

        var response = await Client.PostAsJsonAsync(VOCABULARY, Add("kubectl", ["cube control"], cleanUp: [mine]));

        var result = (await response.Content.ReadFromJsonAsync<AddTermResult>())!;
        result.CleaningCount.ShouldBe(1);
        result.Term.CleaningCount.ShouldBe(1);
        var queued = await Seed.ReadAsync(mine);
        queued!.State.ShouldBe(CleanTranscriptState.Queued);
        queued.Reason.ShouldBe(CleanTranscriptReason.VocabularyChange);
        queued.TriggerTermId.ShouldBe(result.Term.Id);
        // Their own upload queued their clean-up; the vocabulary change must not have touched it.
        (await Seed.ReadAsync(theirs))!.Reason.ShouldBe(CleanTranscriptReason.Upload);
        result.ToastLabel.ShouldBe("kubectl added. 1 recording is being cleaned up again. Phones get it on their next sync.");
    }

    [Test]
    public async Task Vocabulary_WhenTermDiffersInCase_ShouldFindAffectedRecordings()
    {
        var id = await UploadAsync(text: "we discussed Kubernetes today");

        var response = await Client.GetFromJsonAsync<AffectedView>($"{VOCABULARY}/affected?heard=KUBERNETES");

        response!.RecordingIds.ShouldBe([id]);
    }

    [Test]
    public async Task Affected_WhenFormIsInsideAnotherWord_ShouldNotCount()
    {
        await UploadAsync(text: "the scubanetsq were fine");
        var whole = await UploadAsync(text: "we run Qube Netsq today");

        var response = await Client.GetFromJsonAsync<AffectedView>($"{VOCABULARY}/affected?heard=qube%20netsq");
        var inside = await Client.GetFromJsonAsync<AffectedView>($"{VOCABULARY}/affected?heard=ubanetsq");

        response!.RecordingIds.ShouldBe([whole]);
        response.Label.ShouldBe("1 other recording says “qube netsq”");
        inside!.Count.ShouldBe(0);
    }

    [Test]
    public async Task GetPage_WhenMyWordIsAlsoOnServer_ShouldFlagOverridesServer()
    {
        var me = await Seed.UserIdAsync(ADMIN_EMAIL);
        await Seed.TermAsync(null, "Postgres", ["post gress"]);
        await Seed.TermAsync(me, "postgres", ["postcards"]);
        await Seed.TermAsync(me, "Loki");
        await Seed.TermAsync(me, "Mono", ["the"]);

        var rows = (await Client.GetFromJsonAsync<VocabularyPageView>($"{VOCABULARY}?list=mine"))!.Rows;

        rows.Single(r => r.WriteAs == "postgres").Flags.ShouldBe(["overridesServer"]);
        rows.Single(r => r.WriteAs == "Loki").Flags.ShouldBe(["spellingOnly"]);
        rows.Single(r => r.WriteAs == "Mono").Flags.ShouldBe(["commonWord"]);
    }

    [Test]
    public async Task GetPage_ShouldCountAppliedUsesAndSearch()
    {
        var me = await Seed.UserIdAsync(ADMIN_EMAIL);
        var termId = await Seed.TermAsync(me, "MinIO", ["min io"]);
        await Seed.TermAsync(me, "Grafana", ["grafana"]);
        await Seed.ApplicationAsync(termId, await UploadAsync(), 5);
        await Seed.ApplicationAsync(termId, await UploadAsync(), 3);

        var page = (await Client.GetFromJsonAsync<VocabularyPageView>($"{VOCABULARY}?list=mine&q=min"))!;

        page.Rows.Select(r => r.WriteAs).ShouldBe(["MinIO"]);
        page.Rows[0].AppliedLabel.ShouldBe("8 in 2 recordings");
        page.Total.ShouldBe(1);
        page.Counts.Mine.ShouldBe(2);
        page.MoreLabel.ShouldBe("Showing 1 of 1");
        page.Rows[0].AddedByLabel.ShouldBe("You");
    }

    [Test]
    public async Task GetPhone_ShouldPutMyWordAboveTheServersOnAClash()
    {
        var me = await Seed.UserIdAsync(ADMIN_EMAIL);
        await Seed.TermAsync(null, "Postgres", ["post gress"]);
        await Seed.TermAsync(null, "Halyard", ["hal yard"], note: "Customer name");
        var mine = await Seed.TermAsync(me, "Postgres", ["postcards"]);

        var phone = (await Client.GetFromJsonAsync<PhoneVocabularyView>($"{VOCABULARY}/phone"))!;

        phone.Rows.Select(r => (r.WriteAs, r.List)).ShouldBe([("Postgres", "mine"), ("Halyard", "server")]);
        phone.Rows[0].Id.ShouldBe(mine);
        phone.Rows[0].OverridesServer.ShouldBeTrue();
        phone.Rows[1].Locked.ShouldBeTrue();
        phone.Rows[1].Note.ShouldBe("Customer name");
        phone.Rows[0].Note.ShouldBeNull();
        phone.Rows[0].IsNew.ShouldBeTrue();
        phone.Hotwords.ShouldBe(["Postgres", "Halyard"]);
        phone.Counts.ShouldBe(new PhoneCountsView(2, 1, 1));
        phone.Stamp.ShouldNotBeNullOrEmpty();
    }

    [Test]
    public async Task DeleteServerTerm_WhenMember_ShouldReturn403()
    {
        var termId = await Seed.TermAsync(null, "Halyard", ["hal yard"]);
        using var member = ClientFor(await TestUsers.ApprovedAsync("vocab-api-delete@example.test"));

        var response = await member.DeleteAsync($"{VOCABULARY}/{termId}");

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await Client.GetFromJsonAsync<VocabularyPageView>($"{VOCABULARY}?list=server"))!.Total.ShouldBe(1);
    }

    [Test]
    public async Task UpdateTerm_WhenItIsSomeoneElses_ShouldReturn404()
    {
        var termId = await Seed.TermAsync(await Seed.UserIdAsync(ADMIN_EMAIL), "private", ["priv"]);
        using var member = ClientFor(await TestUsers.ApprovedAsync("vocab-api-update@example.test"));

        var response = await member.PutAsJsonAsync($"{VOCABULARY}/{termId}", new { writeAs = "stolen", heardAs = new[] { "priv" } });

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task UpdateTerm_WhenWriteAsIsTaken_ShouldReturn409AndDeleteShouldRemoveTheWord()
    {
        var me = await Seed.UserIdAsync(ADMIN_EMAIL);
        await Seed.TermAsync(me, "Alpha", ["al fa"]);
        var beta = await Seed.TermAsync(me, "Beta", ["bee ta"]);

        (await Client.PutAsJsonAsync($"{VOCABULARY}/{beta}", new { writeAs = "alpha", heardAs = new[] { "bee ta" } })).StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await Client.DeleteAsync($"{VOCABULARY}/{beta}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        (await Client.GetFromJsonAsync<VocabularyPageView>($"{VOCABULARY}?list=mine"))!.Rows.Select(r => r.WriteAs).ShouldBe(["Alpha"]);
    }

    [Test]
    public async Task Reclean_WhenIdsIncludeSomeoneElses_ShouldQueueOnlyMine()
    {
        // VocabularyGuards answers 404 for any recording that isn't the caller's, before the service runs, so a mixed list queues nothing.
        using var member = ClientFor(await TestUsers.ApprovedAsync("vocab-api-reclean@example.test"));
        var mine = await UploadAsync();
        var theirs = await UploadAsync(member);

        var mixed = await Client.PostAsJsonAsync($"{VOCABULARY}/reclean", new { recordingIds = new[] { mine, theirs } });
        var own = await Client.PostAsJsonAsync($"{VOCABULARY}/reclean", new { recordingIds = new[] { mine } });
        var again = await Client.PostAsJsonAsync($"{VOCABULARY}/reclean", new { recordingIds = new[] { mine } });

        mixed.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await own.Content.ReadFromJsonAsync<JsonNode>())!["queued"]!.GetValue<int>().ShouldBe(1);
        (await again.Content.ReadFromJsonAsync<JsonNode>())!["queued"]!.GetValue<int>().ShouldBe(0);
        (await Seed.ReadAsync(mine))!.State.ShouldBe(CleanTranscriptState.Queued);
        // Their own upload queued their clean-up; the vocabulary change must not have touched it.
        (await Seed.ReadAsync(theirs))!.Reason.ShouldBe(CleanTranscriptReason.Upload);
    }
}
