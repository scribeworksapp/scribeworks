using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Agents.Search;
using ScribeWorks.WebApi.Features.Agents.Tools;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Tests.Agents;
using ScribeWorks.WebApi.Tests.Agents.Mcp;
using ScribeWorks.WebApi.Tests.Recordings;
using ScribeWorks.WebApi.Tests.Support;

namespace ScribeWorks.WebApi.Tests.Agents.Search;

// Cross-provider transcript token behaviour must match SQLite FTS5 unicode61 on both providers.
[TestFixture]
[CancelAfter(120000)]
public class TranscriptSearchFtsParityTests : RecordingsFixture
{
    private static readonly DateTimeOffset OlderRecordedAt = new(2026, 12, 5, 10, 0, 0, TimeSpan.FromHours(7));
    private static readonly DateTimeOffset NewerRecordedAt = new(2026, 12, 5, 14, 0, 0, TimeSpan.FromHours(7));

    public static IEnumerable<TestCaseData> TranscriptMatchCases()
    {
        yield return new TestCaseData("Shipped from Tromsø.", "tromsø", true).SetName("Tromso_native_case");
        yield return new TestCaseData("Shipped from Tromsø.", "TROMSØ", true).SetName("Tromso_upper_case");
        yield return new TestCaseData("Shipped from Tromsø.", "tromso", false).SetName("Tromso_ascii_miss");
        yield return new TestCaseData("Turn at the Straße sign.", "straße", true).SetName("Strasse_native");
        yield return new TestCaseData("Turn at the Straße sign.", "STRAẞE", true).SetName("Strasse_upper_eszett");
        yield return new TestCaseData("Turn at the Straße sign.", "strasse", false).SetName("Strasse_ascii_miss");
        yield return new TestCaseData("The ılık drink is warm.", "ilik", false).SetName("Turkish_dotless_miss");
        yield return new TestCaseData("Flights to İzmir.", "izmir", true).SetName("Izmir_latin_capital_i");
        yield return new TestCaseData("An élan toward the finish.", "elan", true).SetName("Elan_fold");
        yield return new TestCaseData("Saw the Зебра at the zoo.", "зебра", true).SetName("Cyrillic_lower");
        yield return new TestCaseData("Saw the Зебра at the zoo.", "ЗЕБРА", true).SetName("Cyrillic_upper");
        yield return new TestCaseData("Travel to 서울 tonight.", "서울", true).SetName("Hangul");
        yield return new TestCaseData("She said नमस्ते to us.", "नमस्ते", true).SetName("Devanagari_greeting");
        yield return new TestCaseData("We study हिन्दी together.", "हिन्दी", true).SetName("Devanagari_word");
        yield return new TestCaseData("เลข เก้า มาครบ.", "เก้า", true).SetName("Thai_syllable");
        yield return new TestCaseData("Meeting in 東京 next week.", "東京", true).SetName("Cjk");
        yield return new TestCaseData("قال سلام ثم ودع.", "سلام", true).SetName("Arabic_without_harakat");
        yield return new TestCaseData("قَالَ سَلَامٌ ثُمَّ وَدَّعَ.", "سلام", false).SetName("Arabic_with_harakat");
        yield return new TestCaseData("אמר שלום ואז עזב.", "שלום", true).SetName("Hebrew_without_niqqud");
        yield return new TestCaseData("אָמַר שָׁלוֹם וְאָז עָזַב.", "שלום", false).SetName("Hebrew_with_niqqud");
    }

    public static IEnumerable<TestCaseData> DocumentedDifferenceCases()
    {
        // D4: SQLite may match fragments at combining marks; Postgres keeps the whole token.
        yield return new TestCaseData("السَّلَامُ عَلَيْكُمْ", "الس", true, false).SetName("DocDiff_Arabic_subtoken");
        yield return new TestCaseData("אָמַר שָׁלוֹם", "ש", true, false).SetName("DocDiff_Hebrew_subtoken");
        yield return new TestCaseData("She said नमस्ते.", "नमस", true, false).SetName("DocDiff_Devanagari_subtoken");
        yield return new TestCaseData("เลข เก้า มาครบ.", "เก", true, false).SetName("DocDiff_Thai_subtoken");
        // D4: Postgres strips U+0300–U+036F combining accents on Greek/Cyrillic more aggressively than SQLite.
        yield return new TestCaseData("Текст про май.", "маи", false, true).SetName("DocDiff_Cyrillic_combine_fold");
    }

    [TestCaseSource(nameof(DocumentedDifferenceCases))]
    public async Task Search_DocumentedPostgresDifferences_ShouldMatchExpectedPerProvider(
        string segment,
        string query,
        bool sqliteExpectHit,
        bool postgresExpectHit)
    {
        var owner = await OwnerAsync($"doc-{Guid.NewGuid():N}");
        await AgentTestRecordings.UploadAsync(owner.Http, "Documented diff", [new SegmentInput(0, 3000, segment)]);
        await using var agent = await McpTestClient.ForAgentAsync(this, owner.Email, "read");

        var expectHit = TestPostgresDatabases.IsEnabled ? postgresExpectHit : sqliteExpectHit;
        (await HitCountAsync(agent, query)).ShouldBe(expectHit ? 1 : 0);
    }

    [TestCaseSource(nameof(TranscriptMatchCases))]
    public async Task Search_TranscriptTokenBehaviour_ShouldMatchOnBothProviders(string segment, string query, bool expectHit)
    {
        var owner = await OwnerAsync($"case-{Guid.NewGuid():N}");
        await AgentTestRecordings.UploadAsync(owner.Http, "Token case", [new SegmentInput(0, 3000, segment)]);
        await using var agent = await McpTestClient.ForAgentAsync(this, owner.Email, "read");

        var count = await HitCountAsync(agent, query);
        if (expectHit)
        {
            count.ShouldBe(1);
        }
        else
        {
            count.ShouldBe(0);
        }
    }

    [Test]
    public async Task Search_WithDecomposedCafe_ShouldFindCafeQuery()
    {
        var owner = await OwnerAsync("decomposed-cafe");
        var decomposed = string.Concat("We met at the cafe", "\u0301", " downtown.");
        await AgentTestRecordings.UploadAsync(owner.Http, "Coffee", [new SegmentInput(0, 3000, decomposed)]);
        await using var agent = await McpTestClient.ForAgentAsync(this, owner.Email, "read");

        (await HitCountAsync(agent, "cafe")).ShouldBe(1);
    }

    [Test]
    public async Task Search_WithPunctuationBoundaries_ShouldSplitLikeUnicode61()
    {
        var owner = await OwnerAsync("punct");
        await AgentTestRecordings.UploadAsync(owner.Http, "Tokens", [
            new SegmentInput(0, 3000, "alice@example.test foo-bar foo_bar v1.2 COVID-19 notes."),
        ]);
        await using var agent = await McpTestClient.ForAgentAsync(this, owner.Email, "read");

        (await HitCountAsync(agent, "alice")).ShouldBe(1);
        (await HitCountAsync(agent, "foo")).ShouldBe(1);
        (await HitCountAsync(agent, "v1")).ShouldBe(1);
        (await HitCountAsync(agent, "covid")).ShouldBe(1);
    }

    [Test]
    public async Task Search_WhenTitleUsesNonAsciiCase_ShouldNotBeatSQLiteTitleRules()
    {
        var owner = await OwnerAsync("title-case");
        await AgentTestRecordings.UploadAsync(owner.Http, "Élan", [new SegmentInput(0, 3000, "Body without that word.")]);
        await using var agent = await McpTestClient.ForAgentAsync(this, owner.Email, "read");

        var (_, json) = await agent.CallToolAsync(SearchRecordingsTool.NAME, new { query = "élan" });
        json.GetProperty("hits").GetArrayLength().ShouldBe(0);
    }

    [Test]
    public async Task Search_WithDenseVersusLongNeedleSegment_ShouldPreferTheShortHitAtLimitOne()
    {
        var owner = await OwnerAsync("rank");
        var filler = string.Join(' ', Enumerable.Repeat("noise", 50));
        var shortId = await AgentTestRecordings.UploadAsync(
            owner.Http,
            "Short",
            [new SegmentInput(0, 3000, "needle")],
            recordedAt: OlderRecordedAt);
        await AgentTestRecordings.UploadAsync(
            owner.Http,
            "Long",
            [new SegmentInput(5000, 8000, $"needle needle {filler}")],
            recordedAt: NewerRecordedAt);
        await using var agent = await McpTestClient.ForAgentAsync(this, owner.Email, "read");

        var (_, json) = await agent.CallToolAsync(SearchRecordingsTool.NAME, new { query = "needle", limit = 1 });
        var hit = json.GetProperty("hits").EnumerateArray().Single();
        hit.GetProperty("recording").GetProperty("id").GetGuid().ShouldBe(shortId);
        hit.GetProperty("line").GetProperty("text").GetString().ShouldBe("needle");
    }

    [Test]
    public async Task Search_WithMultiWordQuery_ShouldPreferTheShorterSegmentAtLimitOne()
    {
        var owner = await OwnerAsync("rank-phrase");
        var filler = string.Join(' ', Enumerable.Repeat("filler", 40));
        var shortId = await AgentTestRecordings.UploadAsync(
            owner.Http,
            "Blue short",
            [new SegmentInput(0, 3000, "blue moon")],
            recordedAt: OlderRecordedAt);
        await AgentTestRecordings.UploadAsync(
            owner.Http,
            "Blue long",
            [new SegmentInput(9000, 12000, $"blue moon {filler}")],
            recordedAt: NewerRecordedAt);
        await using var agent = await McpTestClient.ForAgentAsync(this, owner.Email, "read");

        var (_, json) = await agent.CallToolAsync(SearchRecordingsTool.NAME, new { query = "blue moon", limit = 1 });
        var hit = json.GetProperty("hits").EnumerateArray().Single();
        hit.GetProperty("recording").GetProperty("id").GetGuid().ShouldBe(shortId);
    }

    [Test]
    public async Task Search_WhenThirteenthIndexedWord_ShouldBeFindable()
    {
        var owner = await OwnerAsync("word-thirteen");
        var text = string.Join(' ', Enumerable.Range(1, 12).Select(i => $"lead{i}")) + " onlythirteen";
        await AgentTestRecordings.UploadAsync(owner.Http, "Late word", [new SegmentInput(0, 3000, text)]);
        await using var agent = await McpTestClient.ForAgentAsync(this, owner.Email, "read");

        (await HitCountAsync(agent, "onlythirteen")).ShouldBe(1);
    }

    [Test]
    public async Task Search_WhenTwoHundredthIndexedWord_ShouldBeFindable()
    {
        var owner = await OwnerAsync("word-two-hundred");
        var text = string.Join(' ', Enumerable.Range(1, 199).Select(i => $"pad{i}")) + " wordtwohundred";
        await AgentTestRecordings.UploadAsync(owner.Http, "Deep word", [new SegmentInput(0, 3000, text)]);
        await using var agent = await McpTestClient.ForAgentAsync(this, owner.Email, "read");

        (await HitCountAsync(agent, "wordtwohundred")).ShouldBe(1);
    }

    [Test]
    public async Task Search_WhenQueryContainsNul_ShouldTreatItAsAWordSeparator()
    {
        var owner = await OwnerAsync("nul-query");
        await AgentTestRecordings.UploadAsync(owner.Http, "Nul", [new SegmentInput(0, 3000, "alpha beta gamma.")]);

        var count = await AgentConnectionsHelper.InScopeAsync(this, async services =>
        {
            var user = await services.GetRequiredService<IUserAccounts>().SignInAsync(owner.Email, "nul", null);
            var hits = await services.GetRequiredService<ITranscriptSearch>()
                .SearchAsync(user.Id, "alpha\0beta", null, null, null, 5);
            return hits.Count;
        });
        count.ShouldBe(1);
    }

    [Test]
    public async Task Search_WhenRussianMonthWord_ShouldFindTheStem()
    {
        var owner = await OwnerAsync("may-russian");
        await AgentTestRecordings.UploadAsync(owner.Http, "Russian", [new SegmentInput(0, 3000, "в мае наступил май.")]);
        await using var agent = await McpTestClient.ForAgentAsync(this, owner.Email, "read");

        (await HitCountAsync(agent, "май")).ShouldBe(1);
    }

    private static async Task<int> HitCountAsync(McpTestClient agent, string query)
    {
        var (isError, json) = await agent.CallToolAsync(SearchRecordingsTool.NAME, new { query });
        isError.ShouldBeFalse();
        return json.GetProperty("hits").GetArrayLength();
    }

    private async Task<(HttpClient Http, string Email)> OwnerAsync(string name)
    {
        var email = $"fts-parity-{name}@example.test";
        await TestUsers.ApprovedAsync(email);
        return (ClientFor(email), email);
    }
}