using System.Net.Http.Json;
using ScribeWorks.WebApi.Features.Recordings.Sharing.Contracts;
using ScribeWorks.WebApi.Tests.Recordings;

namespace ScribeWorks.WebApi.Tests.Sharing;

[TestFixture]
public class PeopleSearchTests : RecordingsFixture
{
    private static async Task<string[]> SearchAsync(HttpClient client, string query)
    {
        var found = await client.GetFromJsonAsync<PeopleSearchView>($"/api/people?q={Uri.EscapeDataString(query)}");
        return [.. found!.People.Select(p => p.Email)];
    }

    [Test]
    public async Task Search_ShouldFindByNameOrEmailExcludingMeAndPending()
    {
        using var me = ClientFor(await TestUsers.ApprovedAsync("zed-me@find.example"));
        await TestUsers.ApprovedAsync("zed-two@find.example");
        await TestUsers.ApprovedAsync("amy@find.example");
        await TestUsers.PendingAsync("zed-pending@find.example");
        await TestUsers.RejectedAsync("zed-off@find.example");

        (await SearchAsync(me, "ZED")).ShouldBe(["zed-two@find.example"]);
        (await SearchAsync(me, "@find.example")).ShouldBe(["amy@find.example", "zed-two@find.example"]);
    }

    [Test]
    public async Task Search_WhenQueryShort_ShouldReturnEmpty()
    {
        using var me = ClientFor(await TestUsers.ApprovedAsync("short-me@example.test"));
        await TestUsers.ApprovedAsync("short-other@example.test");

        (await SearchAsync(me, "s")).ShouldBeEmpty();
        (await SearchAsync(me, " s ")).ShouldBeEmpty();
        (await SearchAsync(me, "")).ShouldBeEmpty();
    }

    [Test]
    public async Task Search_WhenNameHasNonAsciiLetters_ShouldIgnoreCase()
    {
        using var me = ClientFor(await TestUsers.ApprovedAsync("accent-me@example.test"));
        await TestUsers.ApprovedAsync("Élodie@accent.example");

        // The fixture names a person by the part of their email before the @.
        (await SearchAsync(me, "él")).ShouldBe(["Élodie@accent.example"]);
        (await SearchAsync(me, "ÉLO")).ShouldBe(["Élodie@accent.example"]);
    }

    [Test]
    public async Task Search_WhenManyMatch_ShouldReturnTenOrderedByName()
    {
        using var me = ClientFor(await TestUsers.ApprovedAsync("many-me@example.test"));
        for (var i = 12; i >= 1; i--)
        {
            await TestUsers.ApprovedAsync($"many-{i:00}@crowd.example");
        }

        var emails = await SearchAsync(me, "crowd.example");

        emails.Length.ShouldBe(10);
        emails.ShouldBe([.. emails.OrderBy(e => e, StringComparer.OrdinalIgnoreCase)]);
        emails[0].ShouldBe("many-01@crowd.example");
    }

    [Test]
    public async Task Search_WhenQueryHasLikeWildcards_ShouldTreatThemAsText()
    {
        using var me = ClientFor(await TestUsers.ApprovedAsync("wild-me@example.test"));
        await TestUsers.ApprovedAsync("wild-one@example.test");

        (await SearchAsync(me, "%%")).ShouldBeEmpty();
        (await SearchAsync(me, "__")).ShouldBeEmpty();
    }

    [Test]
    public async Task Search_WhenPending_ShouldBeRefused()
    {
        using var pending = ClientFor(await TestUsers.PendingAsync("search-pending@example.test"));

        var response = await pending.GetAsync("/api/people?q=anyone");

        response.StatusCode.ShouldBe(System.Net.HttpStatusCode.Forbidden);
    }
}
