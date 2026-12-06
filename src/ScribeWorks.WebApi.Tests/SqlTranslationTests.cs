using System.Collections.Concurrent;
using System.Data.Common;
using System.Net;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Tests.Recordings;

namespace ScribeWorks.WebApi.Tests;

// The filters and sorts on dates, source and title must run in SQL, not after loading every row (SCR-77). These tests read the
// SQL the app sends; loading rows and filtering in memory would leave these clauses out.
[TestFixture]
public class SqlTranslationTests : RecordingsFixture
{
    private static readonly ConcurrentQueue<string> Sent = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        var capture = new CaptureSql();
        services.ConfigureDbContext<AppDbContext>(options => options.AddInterceptors(capture));
        services.ConfigureDbContext<PostgresAppDbContext>(options => options.AddInterceptors(capture));
    };

    [SetUp]
    public void ClearCaptured() => Sent.Clear();

    [Test]
    public async Task ListRecordings_WhenFilteredAndSorted_ShouldDoItInSql()
    {
        await CreateAsync(Client, NewRequest("sql-1"));

        (await Client.GetAsync("/api/recordings?q=plaud&source=plaud")).StatusCode.ShouldBe(HttpStatusCode.OK);

        var select = LastSql(static sql => sql.Contains("Recordings", StringComparison.Ordinal) && sql.Contains("ORDER BY", StringComparison.Ordinal));
        select.ShouldContain("RecordedAt", Case.Insensitive);
        Regex.IsMatch(select, "ORDER BY.*RecordedAt.*DESC", RegexOptions.IgnoreCase | RegexOptions.Singleline).ShouldBeTrue();
        Regex.IsMatch(select, "ILIKE|LIKE", RegexOptions.IgnoreCase).ShouldBeTrue();
        select.ShouldContain("SourceKind", Case.Insensitive);
    }

    [Test]
    public async Task ListPhones_WhenSessionsExist_ShouldCheckExpiryInSql()
    {
        (await Client.GetAsync("/api/auth/device-sessions")).StatusCode.ShouldBe(HttpStatusCode.OK);

        var select = LastSql(static sql => sql.Contains("DeviceSessions", StringComparison.Ordinal) && sql.Contains("ExpiresAt", StringComparison.OrdinalIgnoreCase));
        Regex.IsMatch(select, @"ExpiresAt.*[<>]|[<>].*ExpiresAt", RegexOptions.IgnoreCase | RegexOptions.Singleline).ShouldBeTrue();
        Regex.IsMatch(select, "ORDER BY.*CreatedAt.*DESC", RegexOptions.IgnoreCase | RegexOptions.Singleline).ShouldBeTrue();
    }

    [Test]
    public async Task ListPeople_WhenAdmin_ShouldSortInSql()
    {
        (await Client.GetAsync("/api/admin/people")).StatusCode.ShouldBe(HttpStatusCode.OK);

        var select = LastSql(static sql => sql.Contains("Users", StringComparison.Ordinal) && sql.Contains("ORDER BY", StringComparison.Ordinal));
        select.ShouldContain("CASE", Case.Insensitive);
        Regex.IsMatch(select, "ORDER BY.*CreatedAt.*DESC", RegexOptions.IgnoreCase | RegexOptions.Singleline).ShouldBeTrue();
    }

    [Test]
    public async Task ListRecordings_WhenTitleHasLikeWildcards_ShouldMatchThemLiterally()
    {
        await CreateAsync(Client, NewRequest("sql-wild-1", title: "100% done"));
        await CreateAsync(Client, NewRequest("sql-wild-2", title: "100 percent"));

        var page = await JsonOf(await Client.GetAsync("/api/recordings?q=100%25"));

        page!["rows"]!.AsArray().Select(r => r!["title"]!.GetValue<string>()).ShouldBe(["100% done"]);
    }

    private static string LastSql(Func<string, bool> predicate)
        => Sent.LastOrDefault(predicate).ShouldNotBeNull("expected SQL to be captured");

    private sealed class CaptureSql : DbCommandInterceptor
    {
        public override InterceptionResult<DbDataReader> ReaderExecuting(DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result)
        {
            Sent.Enqueue(command.CommandText);
            return result;
        }

        public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default)
        {
            Sent.Enqueue(command.CommandText);
            return ValueTask.FromResult(result);
        }
    }
}
