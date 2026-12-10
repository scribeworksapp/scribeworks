namespace ScribeWorks.WebApi.Tests.Accounts;

// D35: a page's cookie session counts as use through FindCurrentAsync (/api/me), not through the sign-in the test scheme runs on
// every request.
[TestFixture]
public class LastSeenCookieTests : ApiTestFixture
{
    [Test]
    public async Task Me_WithTheTestScheme_ShouldTouch()
    {
        const string email = "seen.me@example.test";
        using var person = ClientFor(await TestUsers.ApprovedAsync(email));
        await LastSeenRead.ClearAsync(this, email);

        using var response = await person.GetAsync("/api/me");

        (await LastSeenRead.OfAsync(this, email)).ShouldBe(Clock.GetUtcNow());
    }

    [Test]
    public async Task OtherRoute_WithTheTestScheme_ShouldNotTouch()
    {
        const string email = "seen.other@example.test";
        using var person = ClientFor(await TestUsers.ApprovedAsync(email));
        await LastSeenRead.ClearAsync(this, email);

        using var response = await person.GetAsync("/api/probes/ping");

        (await LastSeenRead.OfAsync(this, email)).ShouldBeNull();
    }

    [Test]
    public async Task Me_WhenPending_ShouldNotTouch()
    {
        const string email = "seen.me.pending@example.test";
        using var person = ClientFor(await TestUsers.PendingAsync(email));

        using var response = await person.GetAsync("/api/me");

        (await LastSeenRead.OfAsync(this, email)).ShouldBeNull();
    }
}
