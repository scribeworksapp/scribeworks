using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Tests.Support;

namespace ScribeWorks.WebApi.Tests.Summaries;

[TestFixture]
public class SummariesSchemaHostTests : ApiTestFixture
{
    private static readonly string[] Tables =
        ["SummaryTemplates", "SummaryTemplateSections", "Summaries", "SummaryVersions", "SummaryParts", "LlmSettings"];

    [Test]
    public async Task Migrate_WhenDatabaseIsFresh_ShouldCreateEverySummaryTable()
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        foreach (var table in Tables)
        {
            (await SchemaProbe.TableExistsAsync(db, table)).ShouldBeTrue(table);
        }
    }

    [Test]
    public async Task Migrate_WhenTemplateNameIsOver60_ShouldRefuseIt()
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.SummaryTemplates.Add(new SummaryTemplate { Id = Guid.NewGuid(), Name = new string('n', 61), WhenToUse = "w", Instructions = "i" });

        await Should.ThrowAsync<DbUpdateException>(() => db.SaveChangesAsync());
    }

    [Test]
    public async Task Migrate_WhenSecondLlmSettingsRowIsWritten_ShouldRefuseIt()
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.LlmSettings.Add(new LlmSettingsRow());
        await db.SaveChangesAsync();

        db.LlmSettings.Add(new LlmSettingsRow { Id = 2 });

        await Should.ThrowAsync<DbUpdateException>(() => db.SaveChangesAsync());
    }
}