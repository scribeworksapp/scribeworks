using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Agents.Search;
using ScribeWorks.WebApi.Features.Agents.Tools;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Tests.Agents.Mcp;
using ScribeWorks.WebApi.Tests.Auth;
using ScribeWorks.WebApi.Tests.Recordings;
using ScribeWorks.WebApi.Tests.Support;

namespace ScribeWorks.WebApi.Tests.Agents.Search;

[TestFixture]
[RequiresTestPostgres]
[CancelAfter(120000)]
public class PostgresSearchTests : RecordingsFixture
{
    [SetUp]
    public void RequirePostgresMode()
    {
        if (!TestPostgresDatabases.IsEnabled)
        {
            Assert.Ignore($"{TestPostgresDatabases.TestDbSetting}=postgres is required for this fixture.");
        }
    }

    [Test]
    public async Task PostgresSearch_WhenLocaleC_ShouldStillIndexUnicodeScripts()
    {
        var connection = TestPostgresDatabases.CreateEmptyLocaleC();
        var blobPath = Path.Combine(Path.GetTempPath(), $"scribe-fts-locale-c-{Guid.NewGuid():N}");
        Directory.CreateDirectory(blobPath);
        try
        {
            await using var factory = TestAppFactory.Create(
                TestAppFactory.NewDatabasePath(),
                ADMIN_EMAIL,
                Clock,
                extraConfig: new Dictionary<string, string?>
                {
                    [DatabaseProviders.ConnectionSetting] = connection,
                    ["SCRIBEWORKS_BLOB_PATH"] = blobPath,
                });
            var email = $"pg-locale-c-{Guid.NewGuid():N}@example.test";
            await new TestUsers(factory.Services, ADMIN_EMAIL).ApprovedAsync(email);
            var owner = ClientFor(factory, email);
            await AgentTestRecordings.UploadAsync(
                owner,
                "Locale C",
                [
                    new SegmentInput(0, 3000, "Зебра in 서울 said नमस्ते and เลข เก้า."),
                ]);

            IReadOnlyList<SearchHit> hits;
            using (var scope = factory.Services.CreateScope())
            {
                var services = scope.ServiceProvider;
                services.GetRequiredService<IHttpContextAccessor>().HttpContext = new DefaultHttpContext
                {
                    Request = { Scheme = "http", Host = new HostString("localhost") },
                };
                var user = await services.GetRequiredService<IUserAccounts>().SignInAsync(email, "locale-c", null);
                var search = services.GetRequiredService<ITranscriptSearch>();
                hits = await search.SearchAsync(user.Id, "зебра", null, null, null, 5);
                hits.Count.ShouldBe(1);
                hits = await search.SearchAsync(user.Id, "서울", null, null, null, 5);
                hits.Count.ShouldBe(1);
                hits = await search.SearchAsync(user.Id, "नमस्ते", null, null, null, 5);
                hits.Count.ShouldBe(1);
                hits = await search.SearchAsync(user.Id, "เก้า", null, null, null, 5);
                hits.Count.ShouldBe(1);
            }
        }
        finally
        {
            Directory.Delete(blobPath, recursive: true);
        }
    }

    public static IEnumerable<TestCaseData> UnicodeSeparatorCases()
    {
        yield return new TestCaseData("alpha\u00A0beta", "beta").SetName("Nbsp");
        yield return new TestCaseData("alpha\u2003beta", "beta").SetName("Em_space");
        yield return new TestCaseData("first\u200Csecond", "second").SetName("Zwnj");
        yield return new TestCaseData("first\u200Dsecond", "second").SetName("Zwj");
        yield return new TestCaseData("alpha\tbeta", "beta").SetName("Tab");
        yield return new TestCaseData("alpha\nbeta", "beta").SetName("Newline");
    }

    [TestCaseSource(nameof(UnicodeSeparatorCases))]
    public async Task PostgresSearch_WhenUnicodeSeparators_ShouldMatchInDefaultAndLocaleCDatabases(string segment, string query)
    {
        foreach (var makeConnection in new Func<string>[] { () => TestPostgresDatabases.CreateEmpty(), () => TestPostgresDatabases.CreateEmptyLocaleC() })
        {
            var connection = makeConnection();
            var blobPath = Path.Combine(Path.GetTempPath(), $"scribe-fts-sep-{Guid.NewGuid():N}");
            Directory.CreateDirectory(blobPath);
            try
            {
                await using var factory = TestAppFactory.Create(
                    TestAppFactory.NewDatabasePath(),
                    ADMIN_EMAIL,
                    Clock,
                    extraConfig: new Dictionary<string, string?>
                    {
                        [DatabaseProviders.ConnectionSetting] = connection,
                        ["SCRIBEWORKS_BLOB_PATH"] = blobPath,
                    });
                var email = $"pg-sep-{Guid.NewGuid():N}@example.test";
                await new TestUsers(factory.Services, ADMIN_EMAIL).ApprovedAsync(email);
                var owner = ClientFor(factory, email);
                await AgentTestRecordings.UploadAsync(owner, "Separators", [new SegmentInput(0, 3000, segment)]);

                using var scope = factory.Services.CreateScope();
                var services = scope.ServiceProvider;
                services.GetRequiredService<IHttpContextAccessor>().HttpContext = new DefaultHttpContext
                {
                    Request = { Scheme = "http", Host = new HostString("localhost") },
                };
                var user = await services.GetRequiredService<IUserAccounts>().SignInAsync(email, "sep", null);
                var hits = await services.GetRequiredService<ITranscriptSearch>().SearchAsync(user.Id, query, null, null, null, 5);
                hits.Count.ShouldBe(1);
            }
            finally
            {
                Directory.Delete(blobPath, recursive: true);
            }
        }
    }

    [Test]
    public async Task PostgresSearch_WhenRankNormalizationIsEnabled_ShouldPreferTheShorterDocument()
    {
        var settings = TestPostgresDatabases.SettingsFor(DbPath, null);
        settings.TryGetValue(DatabaseProviders.ConnectionSetting, out var connectionString).ShouldBeTrue();
        connectionString.ShouldNotBeNullOrWhiteSpace();

        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = """
            WITH q AS (SELECT scribeworks_search_tsquery('needle') AS v)
            SELECT ts_rank_cd(scribeworks_segment_search_vector('needle'), (SELECT v FROM q), 2)
                 > ts_rank_cd(scribeworks_segment_search_vector('needle needle noise noise noise'), (SELECT v FROM q), 2)
            """;
        var shorterWins = (bool)(await command.ExecuteScalarAsync())!;
        shorterWins.ShouldBeTrue();
    }

    [Test]
    public async Task PostgresSearch_WhenDistinctTermsExceedVectorBudget_ShouldIndexEarlyTermsWithoutFailing()
    {
        var settings = TestPostgresDatabases.SettingsFor(DbPath, null);
        settings.TryGetValue(DatabaseProviders.ConnectionSetting, out var connectionString).ShouldBeTrue();
        connectionString.ShouldNotBeNullOrWhiteSpace();

        var terms = new List<string> { "findfirst" };
        terms.AddRange(Enumerable.Range(2, 548).Select(i => $"big{i:D4}" + new string('x', 2030)));
        terms.Add("findlast");
        var segment = string.Join(' ', terms);

        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync();
        await using (var vector = connection.CreateCommand())
        {
            vector.CommandText = "SELECT scribeworks_segment_search_vector(@text) IS NOT NULL";
            vector.Parameters.AddWithValue("text", segment);
            ((bool)(await vector.ExecuteScalarAsync())!).ShouldBeTrue();
        }

        var owner = await OwnerAsync("vector-budget");
        await AgentTestRecordings.UploadAsync(owner.Http, "Budget", [new SegmentInput(0, 3000, segment)]);
        await using var agent = await McpTestClient.ForAgentAsync(this, owner.Email, "read");

        var (firstOk, firstHits) = await agent.CallToolAsync(SearchRecordingsTool.NAME, new { query = "findfirst" });
        firstOk.ShouldBeFalse();
        firstHits.GetProperty("hits").GetArrayLength().ShouldBe(1);

        var (lastOk, lastHits) = await agent.CallToolAsync(SearchRecordingsTool.NAME, new { query = "findlast" });
        lastOk.ShouldBeFalse();
        lastHits.GetProperty("hits").GetArrayLength().ShouldBe(0);
    }

    [Test]
    public async Task PostgresSearch_WhenManyDuplicateTokensPrecedeMarker_BackfillShouldStillIndexMarker()
    {
        var settings = TestPostgresDatabases.SettingsFor(DbPath, null);
        settings.TryGetValue(DatabaseProviders.ConnectionSetting, out var connectionString).ShouldBeTrue();
        connectionString.ShouldNotBeNullOrWhiteSpace();

        var repeated = "dup" + new string('a', 2040);
        var segment = string.Join(' ', Enumerable.Repeat(repeated, 500)) + " afterduplicates";

        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = """
            INSERT INTO "RecordingSegmentsFts" ("RecordingId", "Index", "StartMs", "Text", "SearchVector")
            SELECT gen_random_uuid(), 0, 0, @text, scribeworks_segment_search_vector(@text)
            """;
        command.Parameters.AddWithValue("text", segment);
        await command.ExecuteNonQueryAsync();

        await using var probe = connection.CreateCommand();
        probe.CommandText = "SELECT scribeworks_search_tsquery('afterduplicates') IS NOT NULL";
        ((bool)(await probe.ExecuteScalarAsync())!).ShouldBeTrue();
    }

    [Test]
    public async Task PostgresSearch_WhenQueryHasOversizedTokensBeforeLegalTerms_ShouldNotCountSkippedTowardCap()
    {
        var settings = TestPostgresDatabases.SettingsFor(DbPath, null);
        settings.TryGetValue(DatabaseProviders.ConnectionSetting, out var connectionString).ShouldBeTrue();
        connectionString.ShouldNotBeNullOrWhiteSpace();

        var huge = new string('x', 2050);
        var query = string.Join(' ', Enumerable.Repeat(huge, 12)) + " findable";

        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT coalesce(array_length(scribeworks_search_query_terms(@q), 1), 0),
                   'findable' = ANY(scribeworks_search_query_terms(@q))
            """;
        command.Parameters.AddWithValue("q", query);
        await using var reader = await command.ExecuteReaderAsync();
        await reader.ReadAsync();
        reader.GetInt32(0).ShouldBe(1);
        reader.GetBoolean(1).ShouldBeTrue();
    }

    [Test]
    public async Task PostgresSearch_WhenBackfillIndexesOversizedVectorText_ShouldNotThrow()
    {
        var settings = TestPostgresDatabases.SettingsFor(DbPath, null);
        settings.TryGetValue(DatabaseProviders.ConnectionSetting, out var connectionString).ShouldBeTrue();
        connectionString.ShouldNotBeNullOrWhiteSpace();

        var segment = string.Join(' ', Enumerable.Range(1, 550).Select(i => $"back{i:D4}" + new string('b', 2030)));

        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = """
            INSERT INTO "RecordingSegmentsFts" ("RecordingId", "Index", "StartMs", "Text", "SearchVector")
            SELECT gen_random_uuid(), 0, 0, @text, scribeworks_segment_search_vector(@text)
            """;
        command.Parameters.AddWithValue("text", segment);
        await command.ExecuteNonQueryAsync();
    }

    [Test]
    public async Task PostgresSearch_WhenSegmentContainsOversizedToken_ShouldStillIndexOtherWords()
    {
        var owner = await OwnerAsync("oversized");
        var huge = new string('x', 2050);
        await AgentTestRecordings.UploadAsync(
            owner.Http,
            "Huge token",
            [new SegmentInput(0, 3000, $"{huge} keepfindable marker.")]);
        await using var agent = await McpTestClient.ForAgentAsync(this, owner.Email, "read");

        var (foundError, found) = await agent.CallToolAsync(SearchRecordingsTool.NAME, new { query = "keepfindable" });
        foundError.ShouldBeFalse();
        found.GetProperty("hits").GetArrayLength().ShouldBe(1);
        var (hugeError, hugeHits) = await agent.CallToolAsync(SearchRecordingsTool.NAME, new { query = "x" });
        hugeError.ShouldBeFalse();
        hugeHits.GetProperty("hits").GetArrayLength().ShouldBe(0);
    }

    [Test]
    public async Task PostgresSearch_WhenSegmentEdited_ShouldFindTheNewTextNotTheOld()
    {
        var owner = await OwnerAsync("segment-edit");
        var id = await AgentTestRecordings.UploadAsync(owner.Http, "Edit me", [new SegmentInput(0, 3000, "Original wording.")]);
        await using var agent = await McpTestClient.ForAgentAsync(this, owner.Email, "read");

        var (_, before) = await agent.CallToolAsync(SearchRecordingsTool.NAME, new { query = "original" });
        before.GetProperty("hits").GetArrayLength().ShouldBe(1);

        await AgentConnectionsHelper.InScopeAsync(this, async services =>
        {
            var db = services.GetRequiredService<AppDbContext>();
            var segment = db.RecordingSegments.Single(s => s.RecordingId == id);
            segment.Text = "Revised conclusion.";
            await db.SaveChangesAsync();
            return 0;
        });

        var (_, afterOld) = await agent.CallToolAsync(SearchRecordingsTool.NAME, new { query = "original" });
        afterOld.GetProperty("hits").GetArrayLength().ShouldBe(0);

        var (_, afterNew) = await agent.CallToolAsync(SearchRecordingsTool.NAME, new { query = "revised" });
        afterNew.GetProperty("hits").GetArrayLength().ShouldBe(1);
        afterNew.GetProperty("hits")[0].GetProperty("line").GetProperty("text").GetString().ShouldBe("Revised conclusion.");
    }

    [Test]
    public async Task PostgresSearch_WhenSegmentsWrittenOutsideSearchPath_ShouldStayIndexed()
    {
        var schema = "swfts" + Guid.NewGuid().ToString("N")[..8];
        var connection = TestPostgresDatabases.CreateEmpty();
        var builder = new NpgsqlConnectionStringBuilder(connection) { SearchPath = schema };
        var blobPath = Path.Combine(Path.GetTempPath(), $"scribe-fts-schema-{Guid.NewGuid():N}");
        Directory.CreateDirectory(blobPath);
        try
        {
            await using (var setup = new NpgsqlConnection(connection))
            {
                await setup.OpenAsync();
                await using var create = setup.CreateCommand();
                create.CommandText = $"CREATE SCHEMA \"{schema}\"";
                await create.ExecuteNonQueryAsync();
            }

            await using var factory = TestAppFactory.Create(
                TestAppFactory.NewDatabasePath(),
                ADMIN_EMAIL,
                Clock,
                extraConfig: new Dictionary<string, string?>
                {
                    [DatabaseProviders.ConnectionSetting] = builder.ConnectionString,
                    ["SCRIBEWORKS_BLOB_PATH"] = blobPath,
                });
            var email = $"pg-schema-{Guid.NewGuid():N}@example.test";
            await new TestUsers(factory.Services, ADMIN_EMAIL).ApprovedAsync(email);
            var owner = ClientFor(factory, email);
            var recordingId = await AgentTestRecordings.UploadAsync(owner, "Schema path", [new SegmentInput(0, 3000, "Indexed through the api.")]);

            await using (var outsider = new NpgsqlConnection(connection))
            {
                await outsider.OpenAsync();
                await using var path = outsider.CreateCommand();
                path.CommandText = "SET search_path TO public";
                await path.ExecuteNonQueryAsync();

                await using var insert = outsider.CreateCommand();
                insert.CommandText = $"""
                    INSERT INTO "{schema}"."RecordingSegments" ("RecordingId", "Index", "StartMs", "EndMs", "Text")
                    VALUES (@recordingId, 1, 5000, 8000, 'Inserted with public search_path only.')
                    """;
                insert.Parameters.AddWithValue("recordingId", recordingId);
                await insert.ExecuteNonQueryAsync();
            }

            IReadOnlyList<SearchHit> hits;
            using (var scope = factory.Services.CreateScope())
            {
                var services = scope.ServiceProvider;
                services.GetRequiredService<IHttpContextAccessor>().HttpContext = new DefaultHttpContext
                {
                    Request = { Scheme = "http", Host = new HostString("localhost") },
                };
                var user = await services.GetRequiredService<IUserAccounts>().SignInAsync(email, "schema", null);
                hits = await services.GetRequiredService<ITranscriptSearch>().SearchAsync(user.Id, "public", null, null, null, 10);
            }

            hits.Select(h => h.Line!.Text).ShouldContain("Inserted with public search_path only.");
        }
        finally
        {
            Directory.Delete(blobPath, recursive: true);
        }
    }

    private async Task<(HttpClient Http, string Email)> OwnerAsync(string name)
    {
        var email = $"pg-search-{name}@example.test";
        await TestUsers.ApprovedAsync(email);
        return (ClientFor(email), email);
    }
}