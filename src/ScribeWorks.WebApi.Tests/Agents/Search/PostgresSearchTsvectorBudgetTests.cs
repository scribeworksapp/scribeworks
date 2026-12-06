using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Agents.Search;
using ScribeWorks.WebApi.Features.Agents.Tools;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Tests.Agents.Mcp;
using ScribeWorks.WebApi.Tests.Recordings;
using ScribeWorks.WebApi.Tests.Support;

namespace ScribeWorks.WebApi.Tests.Agents.Search;

[TestFixture]
[RequiresTestPostgres]
[CancelAfter(300000)]
public class PostgresSearchTsvectorBudgetTests : RecordingsFixture
{
    [SetUp]
    public void RequirePostgresMode()
    {
        if (!TestPostgresDatabases.IsEnabled)
        {
            Assert.Ignore($"{TestPostgresDatabases.TestDbSetting}=postgres is required for this fixture.");
        }
    }

    public static IEnumerable<TestCaseData> BackfillDuplicateSegments()
    {
        yield return new TestCaseData(
            SearchHeavySegmentBuilders.RepeatedToken(514, new string('a', 2046), "m514end"),
            "m514end").SetName("Backfill_FiveFourteenLongRepeats");
        yield return new TestCaseData(
            SearchHeavySegmentBuilders.SeveralRepeatedLongTokens(5, 300, "multimarker"),
            "multimarker").SetName("Backfill_SeveralTokensRepeated");
        yield return new TestCaseData(
            SearchHeavySegmentBuilders.DistinctPlusRepeats(550, 300, "mixmarker"),
            "mixmarker").SetName("Backfill_DistinctPlusRepeats");
        yield return new TestCaseData(
            SearchHeavySegmentBuilders.RepeatedToken(20_000, "same", "finalmarker"),
            "finalmarker").SetName("Backfill_TwentyThousandRepeatsPastClamp");
    }

    [TestCaseSource(nameof(BackfillDuplicateSegments))]
    public async Task PostgresSearch_WhenHeavyDuplicates_BackfillShouldIndexMarker(string segment, string marker)
    {
        await using var connection = await OpenConnectionAsync();
        await BackfillVectorAsync(connection, segment);
        (await VectorFitsAsync(connection, segment)).ShouldBeTrue();

        var owner = await OwnerAsync($"bf-{marker}");
        await AgentTestRecordings.UploadAsync(owner.Http, "Backfill dup", [new SegmentInput(0, 3000, segment)]);
        await using var agent = await McpTestClient.ForAgentAsync(this, owner.Email, "read");

        var (error, json) = await agent.CallToolAsync(SearchRecordingsTool.NAME, new { query = marker });
        error.ShouldBeFalse();
        json.GetProperty("hits").GetArrayLength().ShouldBe(1);
    }

    [Test]
    public async Task PostgresSearch_WhenRandomGeneratedSegments_ShouldStayWithinBoundAndRemainSearchable()
    {
        var rng = new Random(12_345);
        await using var connection = await OpenConnectionAsync();
        for (var i = 0; i < 48; i++)
        {
            var head = $"head{i:D3}";
            var tail = $"tail{i:D3}";
            var terms = new List<string> { head };
            var pieces = rng.Next(8, 60);
            for (var p = 0; p < pieces; p++)
            {
                terms.Add(rng.Next(6) switch
                {
                    0 => $"s{p}",
                    1 => new string('m', rng.Next(20, 400)),
                    2 => new string('l', rng.Next(500, 2046)),
                    3 => terms[rng.Next(terms.Count)],
                    4 => $"big{p}" + new string('x', rng.Next(100, 1800)),
                    _ => $"w{p}",
                });
            }

            terms.Add(tail);
            var segment = string.Join(' ', terms);
            (await VectorFitsAsync(connection, segment)).ShouldBeTrue();
            (await VectorSizeAsync(connection, segment)).ShouldBeLessThan(1_048_575);
        }

        var owner = await OwnerAsync("seed-gen");
        var sample = BuildDeterministicSample();
        await AgentTestRecordings.UploadAsync(owner.Http, "Gen", [new SegmentInput(0, 3000, sample.Segment)]);
        await using var agent = await McpTestClient.ForAgentAsync(this, owner.Email, "read");

        foreach (var marker in sample.Markers)
        {
            var (error, json) = await agent.CallToolAsync(SearchRecordingsTool.NAME, new { query = marker });
            error.ShouldBeFalse();
            json.GetProperty("hits").GetArrayLength().ShouldBe(1);
        }
    }

    private static (string Segment, IReadOnlyList<string> Markers) BuildDeterministicSample()
    {
        var markers = new List<string>();
        var terms = new List<string>();
        for (var i = 0; i < 12; i++)
        {
            var head = $"head{i:D2}";
            markers.Add(head);
            terms.Add(head);
            terms.AddRange(Enumerable.Repeat(new string('l', 2046), 3));
            terms.AddRange(Enumerable.Repeat($"mid{i}", 200));
        }

        terms.Add("seedsentinel");
        markers.Add("seedsentinel");
        return (string.Join(' ', terms), markers);
    }

    private async Task<(HttpClient Http, string Email)> OwnerAsync(string name)
    {
        var email = $"pg-tvec-{name}@example.test";
        await TestUsers.ApprovedAsync(email);
        return (ClientFor(email), email);
    }

    private async Task<NpgsqlConnection> OpenConnectionAsync()
    {
        var settings = TestPostgresDatabases.SettingsFor(DbPath, null);
        settings.TryGetValue(DatabaseProviders.ConnectionSetting, out var connectionString).ShouldBeTrue();
        var connection = new NpgsqlConnection(connectionString!);
        await connection.OpenAsync();
        return connection;
    }

    private static async Task BackfillVectorAsync(NpgsqlConnection connection, string segment)
    {
        await using var command = connection.CreateCommand();
        command.CommandText = """
            INSERT INTO "RecordingSegmentsFts" ("RecordingId", "Index", "StartMs", "Text", "SearchVector")
            SELECT gen_random_uuid(), 0, 0, @text, scribeworks_segment_search_vector(@text)
            """;
        command.Parameters.AddWithValue("text", segment);
        await command.ExecuteNonQueryAsync();
    }

    private static async Task<bool> VectorFitsAsync(NpgsqlConnection connection, string segment)
    {
        await using var command = connection.CreateCommand();
        command.CommandText = """
            WITH built AS (
                SELECT scribeworks_segment_search_vector(@text) AS vec
            )
            SELECT pg_column_size(vec) <= 1048575
               AND pg_column_size(vec) <= scribeworks_tsvector_datum_bound_max() + 64
            FROM built
            """;
        command.Parameters.AddWithValue("text", segment);
        return (bool)(await command.ExecuteScalarAsync())!;
    }

    private static async Task<int> VectorSizeAsync(NpgsqlConnection connection, string segment)
    {
        await using var command = connection.CreateCommand();
        command.CommandText = "SELECT pg_column_size(scribeworks_segment_search_vector(@text))";
        command.Parameters.AddWithValue("text", segment);
        return Convert.ToInt32(await command.ExecuteScalarAsync());
    }
}