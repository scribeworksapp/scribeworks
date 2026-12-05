using System.Collections.Concurrent;
using System.Data.Common;
using System.Net;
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
        services.ConfigureDbContext<AppDbContext>(options => options.AddInterceptors(new CaptureSql()));

    [SetUp]
    public void ClearCaptured() => Sent.Clear();

    [Test]
    public async Task ListRecordings_WhenFilteredAndSorted_ShouldDoItInSql()
    {
        await CreateAsync(Client, NewRequest("sql-1"));

        (await Client.GetAsync("/api/recordings?q=plaud&source=plaud")).StatusCode.ShouldBe(HttpStatusCode.OK);

        var select = Sent.Last(sql => sql.Contains("FROM \"Recordings\"") && sql.Contains("ORDER BY"));
        select.ShouldContain("ORDER BY \"r\".\"RecordedAt\" DESC");
        select.ShouldContain("LIKE");
        select.ShouldContain("\"r\".\"SourceKind\" =");
    }

    [Test]
    public async Task ListPhones_WhenSessionsExist_ShouldCheckExpiryInSql()
    {
        (await Client.GetAsync("/api/auth/device-sessions")).StatusCode.ShouldBe(HttpStatusCode.OK);

        var select = Sent.Last(sql => sql.Contains("FROM \"DeviceSessions\""));
        select.ShouldContain("\"d\".\"ExpiresAt\" >");
        select.ShouldContain("ORDER BY \"d\".\"CreatedAt\" DESC");
    }

    [Test]
    public async Task ListPeople_WhenAdmin_ShouldSortInSql()
    {
        (await Client.GetAsync("/api/admin/people")).StatusCode.ShouldBe(HttpStatusCode.OK);

        var select = Sent.Last(sql => sql.Contains("FROM \"Users\"") && sql.Contains("ORDER BY"));
        select.ShouldContain("CASE");
        select.ShouldContain("\"u\".\"CreatedAt\" DESC");
    }

    [Test]
    public async Task ListRecordings_WhenTitleHasLikeWildcards_ShouldMatchThemLiterally()
    {
        await CreateAsync(Client, NewRequest("sql-wild-1", title: "100% done"));
        await CreateAsync(Client, NewRequest("sql-wild-2", title: "100 percent"));

        var page = await JsonOf(await Client.GetAsync("/api/recordings?q=100%25"));

        page!["rows"]!.AsArray().Select(r => r!["title"]!.GetValue<string>()).ShouldBe(["100% done"]);
    }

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
