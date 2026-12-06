using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Accounts;
using UserEntity = ScribeWorks.WebApi.Features.Accounts.User;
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

    [Test]
    public async Task TestAppFactory_WhenTwoHostsShareADbPath_ShouldSeeTheSameRows()
    {
        if (!TestPostgresDatabases.IsEnabled)
        {
            Assert.Ignore($"{TestPostgresDatabases.TestDbSetting}=postgres is required.");
        }

        var clock = new FakeTimeProvider(new DateTimeOffset(2026, 6, 4, 12, 30, 0, TimeSpan.Zero));
        var dbPath = TestAppFactory.NewDatabasePath();
        var markerEmail = "shared-dbpath-row@example.test";
        using var hostA = TestAppFactory.Create(dbPath, "admin@example.test", clock);
        using var hostB = TestAppFactory.Create(dbPath, "admin@example.test", clock);
        await using (var scopeA = hostA.Services.CreateAsyncScope())
        {
            var dbA = scopeA.ServiceProvider.GetRequiredService<AppDbContext>();
            dbA.Users.Add(new UserEntity
            {
                Id = Guid.NewGuid(),
                Email = markerEmail,
                Name = "Host A",
                CreatedAt = clock.GetUtcNow(),
                State = UserState.Approved,
            });
            await dbA.SaveChangesAsync();
        }

        await using (var scopeB = hostB.Services.CreateAsyncScope())
        {
            var dbB = scopeB.ServiceProvider.GetRequiredService<AppDbContext>();
            (await dbB.Users.AnyAsync(u => u.Email == markerEmail)).ShouldBeTrue();
        }
    }
}