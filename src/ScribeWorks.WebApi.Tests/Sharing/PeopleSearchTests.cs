using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Accounts;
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

    // A person whose name differs from their email (the fixture names people by the part before the @).
    private async Task<string> ApprovedAsync(string email, string name)
    {
        using var scope = Factory.Services.CreateScope();
        var accounts = scope.ServiceProvider.GetRequiredService<IUserAccounts>();
        var user = await accounts.SignInAsync(email, name, null);
        await accounts.ApproveAsync(user.Id);
        return email;
    }

    [Test]
    public async Task Search_ShouldFindByNameOrEmailExcludingMeAndPending()
    {
        using var me = ClientFor(await ApprovedAsync("quinn.me@find.example", "Quinn Tester"));
        await ApprovedAsync("ava.k@find.example", "Wanda Zephyr");
        await ApprovedAsync("zephyrine@find.example", "Bo Plain");
        await TestUsers.PendingAsync("zephyr-pending@find.example");
        await TestUsers.RejectedAsync("zephyr-off@find.example");

        // Name only: "Wanda" is in no email.
        (await SearchAsync(me, "wanda")).ShouldBe(["ava.k@find.example"]);
        // Email only: "plain" is in Bo's name too, so use a part that is only in the address.
        (await SearchAsync(me, "ephyrine@")).ShouldBe(["zephyrine@find.example"]);
        // Both, case-insensitive, without the caller, the pending or the turned-off person.
        (await SearchAsync(me, "ZEPHYR")).ShouldBe(["zephyrine@find.example", "ava.k@find.example"]);
        // The caller never finds themselves.
        (await SearchAsync(me, "quinn")).ShouldBeEmpty();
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
        await ApprovedAsync("em@acme.example", "Élodie Martin");

        (await SearchAsync(me, "él")).ShouldBe(["em@acme.example"]);
        (await SearchAsync(me, "ÉLO")).ShouldBe(["em@acme.example"]);
        (await SearchAsync(me, "élodie martin")).ShouldBe(["em@acme.example"]);
    }

    [Test]
    public async Task Search_WhenManyMatch_ShouldReturnTenOrderedByNameNotEmail()
    {
        using var me = ClientFor(await TestUsers.ApprovedAsync("many-me@example.test"));
        // Names run opposite to emails: the person named "Person 01" has the last email.
        for (var i = 1; i <= 12; i++)
        {
            await ApprovedAsync($"crowd-{13 - i:00}@crowd.example", $"Person {i:00}");
        }

        var emails = await SearchAsync(me, "crowd.example");

        emails.ShouldBe([.. Enumerable.Range(1, 10).Select(i => $"crowd-{13 - i:00}@crowd.example")]);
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
