using Npgsql;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Tests.Recordings;
using ScribeWorks.WebApi.Tests.Support;

namespace ScribeWorks.WebApi.Tests.Agents.Search;

[TestFixture]
[RequiresTestPostgres]
[CancelAfter(300000)]
public class PostgresSearchTsvectorSerializationEqualityTests : RecordingsFixture
{
    [SetUp]
    public async Task RequirePostgresAndRoundSixReferenceAsync()
    {
        if (!TestPostgresDatabases.IsEnabled)
        {
            Assert.Ignore($"{TestPostgresDatabases.TestDbSetting}=postgres is required for this fixture.");
        }

        await using var connection = await OpenConnectionAsync();
        await PostgresSearchTsvectorTestSql.EnsureRoundSixReferenceAsync(connection);
    }

    [Test]
    public async Task PostgresSearch_WhenSerializationOptimized_VectorsMatchRoundSixOnAdversarialShapes()
    {
        var count = await AssertAllShapesMatchAsync(SearchTsvectorSerializationShapes.AdversarialSegments());
        count.ShouldBe(9);
    }

    [Test]
    public async Task PostgresSearch_WhenSerializationOptimized_VectorsMatchRoundSixOnSeededGeneratorInputs()
    {
        var count = await AssertAllShapesMatchAsync(SearchTsvectorSerializationShapes.SeededGeneratorSegments());
        count.ShouldBe(49);
    }

    private async Task<int> AssertAllShapesMatchAsync(IEnumerable<string> segments)
    {
        var count = 0;
        await using var connection = await OpenConnectionAsync();
        foreach (var segment in segments)
        {
            count++;
            await using var command = connection.CreateCommand();
            command.CommandText = """
                SELECT scribeworks_segment_search_vector(@text) = scribeworks_segment_search_vector_round6(@text),
                       pg_column_size(scribeworks_segment_search_vector(@text)),
                       pg_column_size(scribeworks_segment_search_vector_round6(@text))
                """;
            command.Parameters.AddWithValue("text", segment);
            await using var reader = await command.ExecuteReaderAsync();
            await reader.ReadAsync();
            reader.GetBoolean(0).ShouldBeTrue($"vector mismatch for segment length {segment.Length}");
            reader.GetInt32(1).ShouldBe(reader.GetInt32(2));
        }

        return count;
    }

    private async Task<NpgsqlConnection> OpenConnectionAsync()
    {
        var settings = TestPostgresDatabases.SettingsFor(DbPath, null);
        settings.TryGetValue(DatabaseProviders.ConnectionSetting, out var connectionString).ShouldBeTrue();
        var connection = new NpgsqlConnection(connectionString!);
        await connection.OpenAsync();
        return connection;
    }
}