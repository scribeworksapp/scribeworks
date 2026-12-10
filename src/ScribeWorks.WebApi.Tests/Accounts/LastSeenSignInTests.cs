using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Tests.Auth;
using ScribeWorks.WebApi.Tests.Identity.Google;

namespace ScribeWorks.WebApi.Tests.Accounts;

// D31: a Google sign-in that ends as SignedIn for an Approved person counts as use; Pending and Rejected people never do.
[TestFixture]
public class LastSeenSignInTests : GoogleSignInFixture
{
    [Test]
    public async Task GoogleSignIn_WhenApproved_ShouldTouch()
    {
        const string email = "seen.approved@example.test";
        await TestUsers.ApprovedAsync(email);
        await LastSeenRead.ClearAsync(this, email);
        using var browser = Browser();

        using var response = await SignInAsync(browser, "sub-seen-approved", email);

        (await LastSeenRead.OfAsync(this, email)).ShouldBe(Clock.GetUtcNow());
    }

    [Test]
    public async Task GoogleSignIn_WithAnInvite_ShouldTouch()
    {
        const string email = "seen.invited@example.test";
        var links = await InviteHelpers.CreateInviteAsync(Client, [email], "member");
        using var browser = Browser();

        using var response = await SignInWithInviteAsync(browser, "sub-seen-invited", email, InviteHelpers.TokenOf(links["links"]![0]!));

        (await LastSeenRead.OfAsync(this, email)).ShouldBe(Clock.GetUtcNow());
    }

    [Test]
    public async Task GoogleSignIn_WhenPending_ShouldNotTouch()
    {
        const string email = "seen.pending@example.test";
        await TestUsers.PendingAsync(email);
        using var browser = Browser();

        using var response = await SignInAsync(browser, "sub-seen-pending", email);

        (await LastSeenRead.OfAsync(this, email)).ShouldBeNull();
    }

    [Test]
    public async Task GoogleSignIn_WhenRejected_ShouldNotTouch()
    {
        const string email = "seen.rejected@example.test";
        await TestUsers.RejectedAsync(email);
        using var browser = Browser();

        using var response = await SignInAsync(browser, "sub-seen-rejected", email);

        (await LastSeenRead.OfAsync(this, email)).ShouldBeNull();
    }
}
