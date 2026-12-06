using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Tests.Support;

namespace ScribeWorks.WebApi.Tests.Data.Postgres;

[RequiresTestPostgres]
[TestFixture]
public sealed class TestAppFactoryPostgresTests
{
    [Test]
    public void TestAppFactory_WhenTwoHostsShareADbPath_ShouldShareTheDatabase()
    {
        if (!TestPostgresDatabases.IsEnabled)
        {
            Assert.Ignore($"{TestPostgresDatabases.TestDbSetting}=postgres is required.");
        }

        var clock = new FakeTimeProvider(new DateTimeOffset(2026, 6, 4, 12, 0, 0, TimeSpan.Zero));
        var dbPath = TestAppFactory.NewDatabasePath();
        using var hostA = TestAppFactory.Create(dbPath, "admin@example.test", clock);
        using var hostB = TestAppFactory.Create(dbPath, "admin@example.test", clock);
        _ = hostA.Services;
        _ = hostB.Services;
        int usersA;
        int usersB;
        using (var scopeA = hostA.Services.CreateScope())
        {
            usersA = scopeA.ServiceProvider.GetRequiredService<AppDbContext>().Users.Count();
        }

        using (var scopeB = hostB.Services.CreateScope())
        {
            usersB = scopeB.ServiceProvider.GetRequiredService<AppDbContext>().Users.Count();
        }

        usersA.ShouldBe(usersB);
    }
}