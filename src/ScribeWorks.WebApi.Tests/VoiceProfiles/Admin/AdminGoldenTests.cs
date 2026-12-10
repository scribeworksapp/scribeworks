using System.Net;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Admin;

// The admin view and the keys-missing error against their goldens. V0-api-voice's route tests cover guards only.
[TestFixture]
public class AdminGoldenTests : AdminFixture
{
    [Test]
    public async Task Get_ShouldMatchAdminVoiceViewGolden()
    {
        foreach (var name in new[] { "golden-a", "golden-b", "golden-c", "golden-d" })
        {
            await EnrolledAsync($"{name}@example.test");
        }

        var view = await GetViewAsync();

        view.ToJsonString().ShouldBe(Golden.Load("voice-profiles/admin-voice-view.json").ToJsonString());
    }

    [Test]
    public async Task Get_WhenKeyStoreNotReady_ShouldMatchTheKeysMissingGolden()
    {
        using var app = await KeysMissingApp.StartAsync();

        var view = await app.GetViewAsync();

        ContractShape.AssertMatches(view, "voice-profiles/admin-voice-view-keys-missing.json");
        var golden = Golden.Load("voice-profiles/admin-voice-view-keys-missing.json");
        view["keyStoreReady"]!.GetValue<bool>().ShouldBeFalse();
        view["keyStoreLabel"]!.GetValue<string>().ShouldBe(golden["keyStoreLabel"]!.GetValue<string>());
        view["unreadableLabel"].ShouldBeNull();
    }

    [Test]
    public async Task On_WhenKeyStoreNotReady_ShouldMatchErrorVoiceKeysMissingGolden()
    {
        using var app = await KeysMissingApp.StartAsync();

        var response = await app.PutAsync(Golden.Load("voice-profiles/admin-turn-on-request.json"));

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await response.Content.ReadAsStringAsync()).ShouldBe(Golden.Load("voice-profiles/error-voice-keys-missing.json").ToJsonString());
    }

    [Test]
    public async Task Get_WhenAPrintCantBeRead_ShouldCountOnlyAndMatchTheUnreadableGolden()
    {
        (await PutAsync(new { enabled = true, policyUrl = POLICY_URL, checklist = true, unusedMonths = 12 })).EnsureSuccessStatusCode();
        var emails = new[] { "unread-a@example.test", "unread-b@example.test", "unread-c@example.test" };
        foreach (var email in emails)
        {
            await EnrolledAsync(email);
        }

        await Voice.MakePrintUnreadableAsync(emails[0]);
        var one = await GetViewAsync();
        await Voice.MakePrintUnreadableAsync(emails[1]);
        var two = await GetViewAsync();

        one["unreadableLabel"]!.GetValue<string>().ShouldBe("1 voice print can't be read");
        two["unreadableLabel"]!.GetValue<string>().ShouldBe("2 voice prints can't be read");
        ContractShape.AssertMatches(two, "voice-profiles/admin-voice-view-unreadable.json");
        two.ToJsonString().ShouldNotContain("unread-");
    }

    [Test]
    public async Task Get_WhenEveryPrintReads_ShouldHaveNoUnreadableLabel()
    {
        await EnrolledAsync("readable@example.test");

        (await GetViewAsync())["unreadableLabel"].ShouldBeNull();
    }
}
