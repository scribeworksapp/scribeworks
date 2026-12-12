using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Tests.Contracts;
using ScribeWorks.WebApi.Tests.Setup;

namespace ScribeWorks.WebApi.Tests.SignUp;

// D12 on a host whose environment sets neither sign-up variable: an admin's saved mode and domains are what everything reads.
// Each test saves what it needs first, so the order doesn't matter.
[TestFixture]
public class SignUpStoredTests : SetupHostFixture
{
    [Test]
    public async Task SignUp_WhenStoredAndNoVariable_UsesStored()
    {
        using var put = await SetupRoutes.PutSignUpAsync(Client, "invite_only", ["Stored.example", "other.example"]);
        put.EnsureSuccessStatusCode();

        var body = await SetupRoutes.BodyAsync(await SetupRoutes.GetSignUpAsync(Client));
        ContractShape.AssertMatches(body, "identity/sign-up-settings.json");
        body["mode"]!.GetValue<string>().ShouldBe("invite_only");
        body["allowedDomains"]!.AsArray().Select(d => d!.GetValue<string>()).ShouldBe(["stored.example", "other.example"]);
        body["modeLocked"]!.GetValue<bool>().ShouldBeFalse();
        body["domainsLocked"]!.GetValue<bool>().ShouldBeFalse();
        var options = JsonNode.Parse(await AnonymousClient.GetStringAsync("/api/auth/options"));
        options!["signupMode"]!.GetValue<string>().ShouldBe("invite_only");
        options["allowedDomains"]!.AsArray().Count.ShouldBe(2);
    }

    [Test]
    public async Task SignUpPut_StoresAndGoogleSignInFollows()
    {
        (await SetupRoutes.PutSignUpAsync(Client, "approval", [])).EnsureSuccessStatusCode();
        using var approvalBrowser = Browser();
        using var pending = await SignInAsync(approvalBrowser, "sub-stored-1", "first.stranger@stranger.test");
        pending.Headers.Location!.OriginalString.ShouldBe("/recordings");
        (await MeAsync(approvalBrowser)).GetProperty("state").GetString().ShouldBe("pending");

        (await SetupRoutes.PutSignUpAsync(Client, "invite_only", ["stored.example"])).EnsureSuccessStatusCode();

        using var refusedBrowser = Browser();
        using var refused = await SignInAsync(refusedBrowser, "sub-stored-2", "second.stranger@stranger.test");
        refused.Headers.Location!.OriginalString.ShouldStartWith("/sign-in?error=not_invited");
        using var domainBrowser = Browser();
        using var allowed = await SignInAsync(domainBrowser, "sub-stored-3", "member@Stored.example");
        allowed.Headers.Location!.OriginalString.ShouldBe("/recordings");
        (await MeAsync(domainBrowser)).GetProperty("state").GetString().ShouldBe("approved");
    }

    [Test]
    public async Task PeopleView_ShowsStoredMode()
    {
        (await SetupRoutes.PutSignUpAsync(Client, "invite_only", ["people.example"])).EnsureSuccessStatusCode();

        var people = await Client.GetFromJsonAsync<JsonNode>("/api/admin/people");

        people!["signup"]!["mode"]!.GetValue<string>().ShouldBe("invite_only");
        people["signup"]!["allowedDomains"]!.AsArray().Select(d => d!.GetValue<string>()).ShouldBe(["people.example"]);
        var check = await Client.GetFromJsonAsync<JsonNode>("/api/admin/sign-in");
        check!["google"]!["signupMode"]!.GetValue<string>().ShouldBe("invite_only");
    }

    [Test]
    public async Task AdminSetup_AfterSignUpSaved_HidesWhoCanJoin()
    {
        (await SetupRoutes.PutSignUpAsync(Client, "approval", [])).EnsureSuccessStatusCode();

        var body = await SetupAsync();

        body["whoCanJoin"]!["show"]!.GetValue<bool>().ShouldBeFalse();
        body["whoCanJoin"]!["reason"]!.GetValue<string>().ShouldBe("configured");
    }
}
