using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Summaries.Engine;
using ScribeWorks.WebApi.Features.Summaries.Templates;

namespace ScribeWorks.WebApi.Tests.SummaryTemplates;

[TestFixture]
public class TemplateCatalogTests : TemplatesFixture
{
    [Test]
    public async Task Catalog_WhenMember_ShouldListServerAndOwnNotOthers()
    {
        const string memberEmail = "catalog-member@example.test";
        using var member = ClientFor(await TestUsers.ApprovedAsync(memberEmail));
        using var other = ClientFor(await TestUsers.ApprovedAsync("catalog-other@example.test"));
        var admins = await CreateTemplateAsync(Client, SaveBody("Customer call", scope: "server"));
        var own = await CreateTemplateAsync(member, SaveBody("Candidate debrief"));
        var theirs = await CreateTemplateAsync(other, SaveBody("Other person's"));
        var adminsOwn = await CreateTemplateAsync(Client, SaveBody("Admin's own"));

        var usable = await UsableByAsync(memberEmail);

        usable.Select(t => t.Name).ShouldBe([.. BuiltInTemplates.All.Select(t => t.Name), "Customer call", "Candidate debrief"]);
        usable.Select(t => t.Id).ShouldContain(admins["id"]!.GetValue<Guid>());
        usable.Select(t => t.Id).ShouldContain(own["id"]!.GetValue<Guid>());
        usable.Select(t => t.Id).ShouldNotContain(theirs["id"]!.GetValue<Guid>());
        usable.Select(t => t.Id).ShouldNotContain(adminsOwn["id"]!.GetValue<Guid>());
        usable.Single(t => t.Name == "Candidate debrief").Sections.Select(s => s.Heading).ShouldBe(["Overview", "Their problems"]);
        usable.Single(t => t.Name == "Meeting").InDetect.ShouldBeTrue();
        usable.Single(t => t.Name == "General").InDetect.ShouldBeFalse();
    }

    [Test]
    public async Task Catalog_WhenFindingOthersPersonalTemplate_ShouldReturnNull()
    {
        using var other = ClientFor(await TestUsers.ApprovedAsync("catalog-owner@example.test"));
        var theirs = await CreateTemplateAsync(other, SaveBody("Not for sharing"));
        var meId = await IdOfAsync("catalog-finder@example.test");

        using var scope = Factory.Services.CreateScope();
        var catalog = scope.ServiceProvider.GetRequiredService<ITemplateCatalog>();

        (await catalog.FindAsync(theirs["id"]!.GetValue<Guid>(), meId, CancellationToken.None)).ShouldBeNull();
        (await catalog.FindAsync((await ServerIdAsync(Client, "Meeting")), meId, CancellationToken.None))!.Name.ShouldBe("Meeting");
        (await catalog.GetGeneralAsync(CancellationToken.None)).Name.ShouldBe("General");
    }

    private async Task<IReadOnlyList<TemplateSpec>> UsableByAsync(string email)
    {
        using var scope = Factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<ITemplateCatalog>().UsableByAsync(await IdOfAsync(email), CancellationToken.None);
    }

    // The catalog has no HTTP surface, so the person's id is read from the table.
    private async Task<Guid> IdOfAsync(string email)
    {
        await TestUsers.ApprovedAsync(email);
        using var scope = Factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().Users.Where(u => u.Email == email).Select(u => u.Id).SingleAsync();
    }
}
