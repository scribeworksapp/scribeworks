using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Agents.Tools;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Vocabulary.Contracts;
using ScribeWorks.WebApi.Infrastructure.Mcp;
using ScribeWorks.WebApi.Tests.Agents.Mcp;
using ScribeWorks.WebApi.Tests.Cleanup;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Agents.Tools;

// list_vocabulary, add_vocabulary_word and update_vocabulary_word against real data.
[TestFixture]
[CancelAfter(60000)]
public class VocabularyToolsTests : CleanupFixture
{
    private const string VOCABULARY = "/api/vocabulary";

    private const string NO_WORD = "That word isn't in your vocabulary.";

    protected override bool RunsCleanupWorker => false;

    [SetUp]
    public async Task EmptyVocabularyAndTurnOffAutoCleanUp()
    {
        await Seed.ClearVocabularyAsync();
        await Seed.SetAutoAsync(ADMIN_EMAIL, false);
    }

    private async Task<(HttpClient Person, McpTestClient Agent)> PersonWithAgentAsync(string email, string scope = "read rename")
        => (ClientFor(await TestUsers.ApprovedAsync(email)), await McpTestClient.ForAgentAsync(this, email, scope));

    private static JsonNode Node(JsonElement json) => JsonNode.Parse(json.GetRawText())!;

    [Test]
    public async Task ListVocabulary_ShouldReturnOnlyThePersonsOwnWords()
    {
        const string email = "vocab-list@example.test";
        await TestUsers.ApprovedAsync(email);
        var me = await Seed.UserIdAsync(email);
        await Seed.TermAsync(null, "Postgres", ["post gress"]);
        await Seed.TermAsync(await Seed.UserIdAsync(ADMIN_EMAIL), "private", ["priv"]);
        await Seed.TermAsync(me, "kubectl", ["cube control"]);
        await Seed.TermAsync(me, "MinIO", ["min io"]);
        var (_, agent) = await PersonWithAgentAsync(email);
        await using var _ = agent;

        var (isError, json) = await agent.CallToolAsync(ListVocabularyTool.NAME, new { });

        isError.ShouldBeFalse();
        ContractShape.AssertMatches(Node(json), "mcp/list-vocabulary.json");
        json.GetProperty("total").GetInt32().ShouldBe(2);
        json.GetProperty("words").EnumerateArray().Select(w => w.GetProperty("writeAs").GetString()).ShouldBe(["kubectl", "MinIO"], ignoreOrder: true);
        json.GetProperty("nextCursor").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [Test]
    public async Task AddVocabularyWord_ShouldShowOnTheVocabularyApi()
    {
        var (person, agent) = await PersonWithAgentAsync("vocab-add@example.test");
        await using var _ = agent;

        var (isError, json) = await agent.CallToolAsync(AddVocabularyWordTool.NAME, new { writeAs = "kubectl", heardAs = new[] { "cube control" } });

        isError.ShouldBeFalse();
        ContractShape.AssertMatches(Node(json), "mcp/add-vocabulary-word.json");
        json.GetProperty("cleaningQueued").GetInt32().ShouldBe(0);
        var wordId = json.GetProperty("word").GetProperty("id").GetGuid();

        var page = (await person.GetFromJsonAsync<VocabularyPageView>($"{VOCABULARY}?list=mine"))!;
        page.Rows.Single().Id.ShouldBe(wordId);
        page.Rows[0].WriteAs.ShouldBe("kubectl");
        page.Rows[0].HeardAs.ShouldBe(["cube control"]);
    }

    [Test]
    public async Task AddVocabularyWord_WhenWriteAsIsEmpty_ShouldMatchTheWebApiError()
    {
        var (_, agent) = await PersonWithAgentAsync("vocab-add-bad@example.test");
        await using var _ = agent;

        var (isError, message) = await agent.CallToolAsync(AddVocabularyWordTool.NAME, new { writeAs = "   " });
        var api = await Client.PostAsJsonAsync(VOCABULARY, new
        {
            list = "mine",
            writeAs = "   ",
            heardAs = Array.Empty<string>(),
            note = (string?)null,
            source = "typed",
            cleanUpRecordingIds = Array.Empty<Guid>(),
        });

        isError.ShouldBeTrue();
        message.GetString().ShouldBe("Write the word the way it should appear.");
        api.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await api.Content.ReadFromJsonAsync<JsonNode>())!["field"]!.GetValue<string>().ShouldBe("writeAs");
    }

    [Test]
    public async Task UpdateVocabularyWord_WhenItIsSomeoneElses_ShouldSayTheWordIsNotInVocabulary()
    {
        var termId = await Seed.TermAsync(await Seed.UserIdAsync(ADMIN_EMAIL), "private", ["priv"]);
        var (_, agent) = await PersonWithAgentAsync("vocab-update-stranger@example.test");
        await using var _ = agent;

        var (isError, message) = await agent.CallToolAsync(UpdateVocabularyWordTool.NAME, new { word = termId.ToString(), writeAs = "stolen" });

        isError.ShouldBeTrue();
        message.GetString().ShouldBe(NO_WORD);
    }

    [Test]
    public async Task AddVocabularyWord_WhenAgentIsReadOnly_ShouldReturnNotAllowed()
    {
        await using var agent = await McpTestClient.ForAgentAsync(this, "vocab-read-add@example.test", "read");

        var (isError, json) = await agent.CallToolAsync(AddVocabularyWordTool.NAME, new { writeAs = "kubectl" });

        isError.ShouldBeTrue();
        json.GetString().ShouldBe(Golden.Load("mcp/error-not-allowed.json")["message"]!.GetValue<string>());
    }

    [Test]
    public async Task UpdateVocabularyWord_WhenAgentIsReadOnly_ShouldReturnNotAllowed()
    {
        await TestUsers.ApprovedAsync("vocab-read-update@example.test");
        var me = await Seed.UserIdAsync("vocab-read-update@example.test");
        var termId = await Seed.TermAsync(me, "kubectl", ["cube control"]);
        await using var agent = await McpTestClient.ForAgentAsync(this, "vocab-read-update@example.test", "read");

        var (isError, json) = await agent.CallToolAsync(UpdateVocabularyWordTool.NAME, new { word = termId.ToString(), note = "x" });

        isError.ShouldBeTrue();
        json.GetString().ShouldBe(McpToolErrors.NOT_ALLOWED_TO_RENAME);
    }

    [Test]
    public async Task AddVocabularyWord_WhenCleanUpAgainIsTrue_ShouldQueueOnlyThePersonsAffectedRecordings()
    {
        const string email = "vocab-reclean-add@example.test";
        var (person, agent) = await PersonWithAgentAsync(email);
        await using var _ = agent;
        await Seed.SetAutoAsync(email, false);
        var mine = await UploadAsync(person, "cube control is broken");
        const string otherEmail = "vocab-reclean-other@example.test";
        var other = ClientFor(await TestUsers.ApprovedAsync(otherEmail));
        await Seed.SetAutoAsync(otherEmail, true);
        var theirs = await UploadAsync(other, "cube control is theirs");
        var unrelated = await UploadAsync(person, "nothing here");

        var (isError, json) = await agent.CallToolAsync(AddVocabularyWordTool.NAME, new
        {
            writeAs = "kubectl",
            heardAs = new[] { "cube control" },
            cleanUpAgain = true,
        });

        isError.ShouldBeFalse();
        json.GetProperty("cleaningQueued").GetInt32().ShouldBe(1);
        var queued = await Seed.ReadAsync(mine);
        queued!.State.ShouldBe(CleanTranscriptState.Queued);
        queued.Reason.ShouldBe(CleanTranscriptReason.VocabularyChange);
        queued.TriggerTermId.ShouldBe(json.GetProperty("word").GetProperty("id").GetGuid());
        (await Seed.ReadAsync(unrelated)).ShouldBeNull();
        var theirClean = await Seed.ReadAsync(theirs);
        theirClean.ShouldNotBeNull();
        theirClean.Reason.ShouldBe(CleanTranscriptReason.Upload);
        theirClean.TriggerTermId.ShouldBeNull();
    }

    [Test]
    public async Task UpdateVocabularyWord_WhenCleanUpAgainIsTrue_ShouldQueueOnlyThePersonsAffectedRecordings()
    {
        const string email = "vocab-reclean-update@example.test";
        var (person, agent) = await PersonWithAgentAsync(email);
        await using var _ = agent;
        await Seed.SetAutoAsync(email, false);
        var termId = await Seed.TermAsync(await Seed.UserIdAsync(email), "kubectl", ["cube control"]);
        var mine = await UploadAsync(person, "we need cube control fixed");
        var other = ClientFor(await TestUsers.ApprovedAsync("vocab-reclean-update-other@example.test"));
        var theirs = await UploadAsync(other, "cube control elsewhere");

        var (isError, json) = await agent.CallToolAsync(UpdateVocabularyWordTool.NAME, new
        {
            word = termId.ToString(),
            heardAs = new[] { "cube control", "cube cuttle" },
            note = "CLI tool",
            cleanUpAgain = true,
        });

        isError.ShouldBeFalse();
        ContractShape.AssertMatches(Node(json), "mcp/update-vocabulary-word.json");
        json.GetProperty("cleaningQueued").GetInt32().ShouldBe(1);
        (await Seed.ReadAsync(mine))!.Reason.ShouldBe(CleanTranscriptReason.VocabularyChange);
        (await Seed.ReadAsync(theirs))!.Reason.ShouldBe(CleanTranscriptReason.Upload);
    }
}