using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Infrastructure.Identity;
using ScribeWorks.WebApi.Tests.Auth;
using ScribeWorks.WebApi.Tests.Recordings;
using ScribeWorks.WebApi.Tests.Support;

namespace ScribeWorks.WebApi.Tests.Data.Postgres;

[RequiresTestPostgres]
[TestFixture]
public sealed class PostgresAcceptanceTests : RecordingsFixture
{
    [Test]
    public async Task Postgres_WhenConnectionSet_ShouldMigrateAndServeAPersonAndARecording()
    {
        var clock = new FakeTimeProvider(new DateTimeOffset(2026, 6, 1, 12, 0, 0, TimeSpan.Zero));
        var connection = TestPostgresDatabases.CreateEmpty();
        var blobPath = Path.Combine(Path.GetTempPath(), $"scribe-works-pg-blobs-{Guid.NewGuid():N}");
        Directory.CreateDirectory(blobPath);
        try
        {
            await using var factory = TestAppFactory.Create(
                TestAppFactory.NewDatabasePath(),
                ADMIN_EMAIL,
                clock,
                extraConfig: new Dictionary<string, string?>
                {
                    [DatabaseProviders.ConnectionSetting] = connection,
                    ["SCRIBEWORKS_BLOB_PATH"] = blobPath,
                });
            var client = ClientFor(factory, await new TestUsers(factory.Services, ADMIN_EMAIL).AdminAsync());
            var id = await CreateAsync(client, NewRequest("pg-accept-1"));
            var detail = await client.GetFromJsonAsync<JsonNode>($"/api/recordings/{id}");
            detail!["title"]!.GetValue<string>().ShouldBe("Plaud · 5 Dec 07:15");
        }
        finally
        {
            if (Directory.Exists(blobPath))
            {
                Directory.Delete(blobPath, recursive: true);
            }
        }
    }

    [Test]
    public async Task Postgres_WhenHostRestarts_ShouldStillOpenTheSessionCookie()
    {
        var clock = new FakeTimeProvider(new DateTimeOffset(2026, 6, 2, 12, 0, 0, TimeSpan.Zero));
        var connection = TestPostgresDatabases.CreateEmpty();
        var pathA = TestAppFactory.NewDatabasePath();
        var pathB = TestAppFactory.NewDatabasePath();
        var extra = new Dictionary<string, string?> { [DatabaseProviders.ConnectionSetting] = connection };
        await using var hostA = TestAppFactory.Create(pathA, ADMIN_EMAIL, clock, extraConfig: extra);
        await new TestUsers(hostA.Services, ADMIN_EMAIL).ApprovedAsync("pg-restart@example.test");
        using var issue = new HttpRequestMessage(HttpMethod.Post, "/api/probes/session-cookie");
        issue.Headers.Add(TestAuthHandler.HEADER, "pg-restart@example.test");
        var issued = await hostA.CreateClient().SendAsync(issue);
        issued.StatusCode.ShouldBe(HttpStatusCode.OK);
        var cookie = issued.Headers.GetValues("Set-Cookie").Single(c => c.StartsWith($"{AuthSetup.SESSION_COOKIE}=", StringComparison.Ordinal)).Split(';')[0];

        await using var hostB = TestAppFactory.Create(pathB, ADMIN_EMAIL, clock, extraConfig: extra);
        using var clientB = hostB.CreateClient();
        clientB.DefaultRequestHeaders.Add("Cookie", cookie);
        var me = await clientB.GetFromJsonAsync<JsonNode>("/api/me");
        me!["signedIn"]!.GetValue<bool>().ShouldBeTrue();
        me["email"]!.GetValue<string>().ShouldBe("pg-restart@example.test");
    }

    [Test]
    public async Task Postgres_WhenStoredEmailDiffersOnlyInCaseFromSignIn_ShouldReturnSameUser()
    {
        var connection = TestPostgresDatabases.CreateEmpty();
        await using var factory = TestAppFactory.Create(
            TestAppFactory.NewDatabasePath(),
            ADMIN_EMAIL,
            new FakeTimeProvider(new DateTimeOffset(2026, 6, 8, 12, 0, 0, TimeSpan.Zero)),
            extraConfig: new Dictionary<string, string?> { [DatabaseProviders.ConnectionSetting] = connection });
        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var accounts = scope.ServiceProvider.GetRequiredService<IUserAccounts>();
        var now = new DateTimeOffset(2026, 6, 8, 12, 0, 0, TimeSpan.Zero);
        var stored = new User
        {
            Id = Guid.NewGuid(),
            Email = "Mixed@Example.test",
            Name = "Mixed",
            CreatedAt = now,
            State = UserState.Approved,
        };
        db.Users.Add(stored);
        await db.SaveChangesAsync();

        var outcome = await accounts.SignInThroughProxyAsync("mixed@example.test", "Mixed");
        outcome.User.ShouldNotBeNull();
        outcome.User.Id.ShouldBe(stored.Id);
        (await db.Users.CountAsync()).ShouldBe(1);
    }

    [Test]
    public async Task Postgres_WhenEmailsDifferOnlyInCase_ShouldRefuseTheSecond()
    {
        var connection = TestPostgresDatabases.CreateEmpty();
        await using var factory = TestAppFactory.Create(
            TestAppFactory.NewDatabasePath(),
            ADMIN_EMAIL,
            new FakeTimeProvider(new DateTimeOffset(2026, 6, 3, 12, 0, 0, TimeSpan.Zero)),
            extraConfig: new Dictionary<string, string?> { [DatabaseProviders.ConnectionSetting] = connection });
        _ = factory.Services;
        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var now = new DateTimeOffset(2026, 6, 3, 12, 0, 0, TimeSpan.Zero);
        db.Users.Add(new User { Id = Guid.NewGuid(), Email = "case@example.test", Name = "First", CreatedAt = now, State = UserState.Approved });
        await db.SaveChangesAsync();
        db.Users.Add(new User { Id = Guid.NewGuid(), Email = "CASE@example.test", Name = "Second", CreatedAt = now, State = UserState.Approved });
        var save = async () => await db.SaveChangesAsync();
        await save.ShouldThrowAsync<DbUpdateException>();
    }
}