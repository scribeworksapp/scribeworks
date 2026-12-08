using System.Net;
using System.Text.Json.Nodes;

namespace ScribeWorks.WebApi.Tests.Identity.Password;

// An admin turns the review account off like anyone else: once rejected, its password no longer signs in, and a session it
// already has is refused as a rejected person's is.
[TestFixture]
public class RejectedReviewAccountTests : PasswordSignInFixture
{
    [Test]
    public async Task SignIn_WhenAdminRejectedReviewAccount_ShouldRefuse()
    {
        using var before = Browser();
        using var first = await PostPasswordAsync(before, REVIEW_EMAIL, REVIEW_PASSWORD);
        first.StatusCode.ShouldBe(HttpStatusCode.OK);

        var people = JsonNode.Parse(await Client.GetStringAsync("/api/admin/people"))!["people"]!.AsArray();
        var reviewer = people.Single(p => p!["email"]!.GetValue<string>() == REVIEW_EMAIL)!;
        reviewer["role"]!.GetValue<string>().ShouldBe("member");
        using var reject = await Client.PostAsync($"/api/admin/people/{reviewer["id"]!.GetValue<string>()}/reject", content: null);
        reject.IsSuccessStatusCode.ShouldBeTrue();

        using var after = Browser();
        using var response = await PostPasswordAsync(after, REVIEW_EMAIL, REVIEW_PASSWORD);

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await MeAsync(after)).GetProperty("signedIn").GetBoolean().ShouldBeFalse();
        (await MeAsync(before)).GetProperty("state").GetString().ShouldBe("rejected");
    }
}
