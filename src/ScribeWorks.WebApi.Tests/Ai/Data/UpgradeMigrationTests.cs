using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Providers;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Tests.Support;

namespace ScribeWorks.WebApi.Tests.Ai.Data;

// Schema test (the documented exception to API-only tests): the LlmProviders migration copies SCR-3's one endpoint to the
// provider "From setup" (D15). The Postgres twin of this migration is built by CI's Postgres migration run.
[TestFixture]
[SqliteOnly("Steps named SQLite migrations on a temporary SQLite file.")]
public class UpgradeMigrationTests
{
    private const string BEFORE = "20261207100209_SuggestedTitles";

    [Test]
    public async Task Upgrade_WhenScr3EndpointSaved_ShouldCreateFromSetupProviderAndDefaultTask()
    {
        await WithDatabaseAsync(
            """INSERT INTO "LlmSettings" ("Id","BaseUrl","ProtectedApiKey","KeyLast4","Model","ContextTokens","AutoSummarise","DefaultMode","BackfillRunning") VALUES (1,'https://api.example.test/v1','sealed-key','4321','gpt-x',32000,1,'Detect',0);""",
            async db =>
            {
                var provider = await db.LlmProviders.AsNoTracking().SingleAsync();
                provider.Id.ShouldBe(LlmProviders.FROM_SETUP_ID);
                provider.Name.ShouldBe("From setup");
                provider.Kind.ShouldBe(ProviderKind.Custom);
                provider.Where.ShouldBe(ModelWhere.Cloud);
                provider.BaseUrl.ShouldBe("https://api.example.test/v1");
                provider.ProtectedApiKey.ShouldBe("sealed-key");
                provider.KeyLast4.ShouldBe("4321");
                provider.Status.ShouldBe(ProviderStatus.Working);
                var model = await db.LlmModels.AsNoTracking().SingleAsync();
                (model.ProviderId, model.ModelId, model.ContextTokens).ShouldBe((LlmProviders.FROM_SETUP_ID, "gpt-x", 32000));
                var task = await db.LlmTaskSettings.AsNoTracking().SingleAsync();
                (task.Task, task.ProviderId, task.ModelId).ShouldBe((LlmTask.Default, LlmProviders.FROM_SETUP_ID, "gpt-x"));
                var row = await db.LlmSettings.AsNoTracking().SingleAsync();
                row.BaseUrl.ShouldBe("https://api.example.test/v1");
                row.DenyDataCollection.ShouldBeTrue();
            });
    }

    [Test]
    public async Task Upgrade_WhenNothingSaved_ShouldCreateNoProvider()
    {
        await WithDatabaseAsync(
            """INSERT INTO "LlmSettings" ("Id","AutoSummarise","DefaultMode","BackfillRunning") VALUES (1,1,'Detect',0);""",
            async db =>
            {
                (await db.LlmProviders.CountAsync()).ShouldBe(0);
                (await db.LlmModels.CountAsync()).ShouldBe(0);
                (await db.LlmTaskSettings.CountAsync()).ShouldBe(0);
            });
    }

    private static async Task WithDatabaseAsync(string seedSql, Func<AppDbContext, Task> assert)
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            var options = new DbContextOptionsBuilder<AppDbContext>().UseSqlite($"Data Source={dbPath}").Options;
            await using var db = new AppDbContext(options);
            await db.Database.GetService<IMigrator>().MigrateAsync(BEFORE);
            await db.Database.ExecuteSqlRawAsync(seedSql);

            await db.Database.MigrateAsync();

            await assert(db);
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }
}
