using ScribeWorks.WebApi.Features.VoiceProfiles;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Page;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Page;

[TestFixture]
public class PageTests : PageFixture
{
    [Test]
    public async Task Page_WhenOff_ShouldMatchTheOffGolden()
    {
        await Voice.SetSwitchAsync(on: false);
        using var person = ClientFor(await TestUsers.ApprovedAsync("page-off@example.test"));

        var page = await PageOfAsync(person);

        ContractShape.AssertMatches(page, "voice-profiles/voice-profile-page-off.json");
        page["state"]!.GetValue<string>().ShouldBe("off");
        page["offLabel"]!.GetValue<string>().ShouldBe("Voice profiles are turned off on this server.");
    }

    [Test]
    public async Task Page_WhenNone_ShouldMatchTheNoneGolden()
    {
        await Voice.SetSwitchAsync(on: true);
        using var person = ClientFor(await TestUsers.ApprovedAsync("page-none@example.test"));

        var page = await PageOfAsync(person);

        ContractShape.AssertMatches(page, "voice-profiles/voice-profile-page-none.json");
        page["state"]!.GetValue<string>().ShouldBe("none");
        page["profile"].ShouldBeNull();
        page["places"]!.AsArray().ShouldBeEmpty();
    }

    [Test]
    public async Task Page_WhenReady_ShouldMatchTheReadyGoldenWithItsLabels()
    {
        await ReadyPersonAsync("page-ready@example.test");
        using var person = ClientFor("page-ready@example.test");

        var page = await PageOfAsync(person);

        ContractShape.AssertMatches(page, "voice-profiles/voice-profile-page-ready.json");
        page["state"]!.GetValue<string>().ShouldBe("ready");
        page["profile"]!["madeLabel"]!.GetValue<string>().ShouldBe("Made 2 Jan 2026");
        page["profile"]!["howLabel"]!.GetValue<string>().ShouldBe("Read a passage · 30 s of speech");
        var signed = page["profile"]!["consentLabel"]!.GetValue<string>();
        signed.ShouldStartWith("Signed by ");
        signed.ShouldEndWith(" on 2 Jan 2026");
        page["places"]!.AsArray().Single()!["stateLabel"]!.GetValue<string>().ShouldBe("Has it");
        page["remakeLabel"].ShouldBeNull();
        page["reconsentLabel"].ShouldBeNull();
    }

    [Test]
    public async Task Page_WhenOtherModel_ShouldBeNeedsRemake()
    {
        await ReadyPersonAsync("page-model@example.test");
        Embedder.ModelSha = new string('a', 64);
        using var person = ClientFor("page-model@example.test");

        var page = await PageOfAsync(person);

        ContractShape.AssertMatches(page, "voice-profiles/voice-profile-page-needs-remake.json");
        page["state"]!.GetValue<string>().ShouldBe("needs_remake");
        page["remakeLabel"]!.GetValue<string>().ShouldBe(VoiceProfileRules.ModelChangedLabel);
        page["reconsentLabel"].ShouldBeNull();
    }

    [Test]
    public async Task Page_WhenOldConsentVersion_ShouldBeNeedsConsent()
    {
        await Voice.SetSwitchAsync(on: true);
        await TestUsers.ApprovedAsync("page-version@example.test");
        await Voice.SeedProfileAsync("page-version@example.test", FakeVoiceEmbedder.PrintOf(1), Embedder.ModelSha, consentVersion: "0");
        using var person = ClientFor("page-version@example.test");

        var page = await PageOfAsync(person);

        ContractShape.AssertMatches(page, "voice-profiles/voice-profile-page-needs-consent.json");
        page["state"]!.GetValue<string>().ShouldBe("needs_consent");
        page["reconsentLabel"]!.GetValue<string>().ShouldBe("What you agreed to has changed. Matching is paused until you sign again.");
        page["remakeLabel"].ShouldBeNull();
        PlaceOf(page, "This server")["detailLabel"]!.GetValue<string>().ShouldBe(VoiceLabels.NOT_USED_UNTIL_SIGN);
    }

    [Test]
    public async Task Page_WhenAdminChangedThePolicyUrl_ShouldBeNeedsConsent()
    {
        await ReadyPersonAsync("page-policy@example.test");
        await Voice.SetSwitchAsync(on: true, policyUrl: "https://example.com/new-policy");
        using var person = ClientFor("page-policy@example.test");

        var page = await PageOfAsync(person);

        page["state"]!.GetValue<string>().ShouldBe("needs_consent");
        page["consent"]!["policyUrl"]!.GetValue<string>().ShouldBe("https://example.com/new-policy");
    }

    [Test]
    public async Task Page_WhenPrintUnreadable_ShouldBeNeedsRemakeWithTheKeysLostLabel()
    {
        await ReadyPersonAsync("page-keys@example.test");
        await Voice.MakePrintUnreadableAsync("page-keys@example.test");
        using var person = ClientFor("page-keys@example.test");

        var page = await PageOfAsync(person);

        page["state"]!.GetValue<string>().ShouldBe("needs_remake");
        page["remakeLabel"]!.GetValue<string>().ShouldBe(VoiceProfileRules.KeysLostLabel);
    }

    [Test]
    public async Task Places_ShouldShowHasItGetsItAndRemovesIt()
    {
        const string EMAIL = "places-labels@example.test";
        var version = Version(await ReadyPersonAsync(EMAIL));
        await Voice.SeedPhoneCopyAsync(await Voice.SeedDeviceSessionAsync(EMAIL, "Has phone"), version, Clock.GetUtcNow());
        await Voice.SeedDeviceSessionAsync(EMAIL, "Fresh phone");
        await Voice.SeedPhoneCopyAsync(await Voice.SeedDeviceSessionAsync(EMAIL, "Old phone"), "0123", Clock.GetUtcNow());
        using var person = ClientFor(EMAIL);

        var ready = await PageOfAsync(person);
        await Voice.MakePrintUnreadableAsync(EMAIL);
        var unusable = await PageOfAsync(person);

        PlaceOf(ready, "Has phone")["stateLabel"]!.GetValue<string>().ShouldBe("Has it");
        PlaceOf(ready, "Fresh phone")["stateLabel"]!.GetValue<string>().ShouldBe("Gets it at next sync");
        PlaceOf(ready, "Old phone")["stateLabel"]!.GetValue<string>().ShouldBe("Gets it at next sync");
        PlaceOf(unusable, "Has phone")["stateLabel"]!.GetValue<string>().ShouldBe("Removes it at next sync");
        PlaceOf(unusable, "Old phone")["stateLabel"]!.GetValue<string>().ShouldBe("Removes it at next sync");
        unusable["places"]!.AsArray().Select(p => p!["name"]!.GetValue<string>()).ShouldNotContain("Fresh phone");
    }

    [Test]
    public async Task Places_HoldsCopy_ShouldBeTrueForServerAndPhonesHoldingAnyVersion()
    {
        const string EMAIL = "places-holds@example.test";
        await ReadyPersonAsync(EMAIL);
        await Voice.SeedPhoneCopyAsync(await Voice.SeedDeviceSessionAsync(EMAIL, "Holding phone"), "0123", Clock.GetUtcNow());
        await Voice.SeedPhoneCopyAsync(await Voice.SeedDeviceSessionAsync(EMAIL, "Empty phone"), null, Clock.GetUtcNow());
        using var person = ClientFor(EMAIL);

        var page = await PageOfAsync(person);

        PlaceOf(page, "This server")["holdsCopy"]!.GetValue<bool>().ShouldBeTrue();
        PlaceOf(page, "Holding phone")["holdsCopy"]!.GetValue<bool>().ShouldBeTrue();
        PlaceOf(page, "Empty phone")["holdsCopy"]!.GetValue<bool>().ShouldBeFalse();
    }

    [Test]
    public async Task Places_ShouldLeaveOutAPhoneWithNothingToDo()
    {
        const string EMAIL = "places-none@example.test";
        await Voice.SetSwitchAsync(on: true);
        await TestUsers.ApprovedAsync(EMAIL);
        await Voice.SeedDeviceSessionAsync(EMAIL, "Idle phone");

        var page = await PageOfAsync(ClientFor(EMAIL));

        page["places"]!.AsArray().ShouldBeEmpty();
    }

    [Test]
    public async Task Places_ShouldMarkTheCallersPhoneCurrent()
    {
        const string EMAIL = "places-current@example.test";
        using var mine = await PhoneClientAsync(EMAIL, "My phone");
        await ReadyPersonAsync(EMAIL);
        await Voice.SeedDeviceSessionAsync(EMAIL, "Spare phone");

        var fromPhone = await PageOfAsync(mine);
        var fromWeb = await PageOfAsync(ClientFor(EMAIL));

        PlaceOf(fromPhone, "My phone")["current"]!.GetValue<bool>().ShouldBeTrue();
        PlaceOf(fromPhone, "Spare phone")["current"]!.GetValue<bool>().ShouldBeFalse();
        PlaceOf(fromWeb, "My phone")["current"]!.GetValue<bool>().ShouldBeFalse();
    }

    [Test]
    public async Task Places_ShouldNeverListAnotherPersonsPhones()
    {
        await TestUsers.ApprovedAsync("places-other@example.test");
        await Voice.SeedDeviceSessionAsync("places-other@example.test", "Their phone");
        await ReadyPersonAsync("places-mine@example.test");

        var page = await PageOfAsync(ClientFor("places-mine@example.test"));

        page["places"]!.AsArray().Select(p => p!["name"]!.GetValue<string>()).ShouldBe(["This server"]);
    }

    [Test]
    public async Task Places_ShouldSayWhenAPhoneLastSynced()
    {
        const string EMAIL = "places-synced@example.test";
        await ReadyPersonAsync(EMAIL);
        await Voice.SeedPhoneCopyAsync(await Voice.SeedDeviceSessionAsync(EMAIL, "Synced phone"), null, Clock.GetUtcNow().AddMinutes(-5));
        await Voice.SeedDeviceSessionAsync(EMAIL, "Never phone");

        var page = await PageOfAsync(ClientFor(EMAIL));

        PlaceOf(page, "Synced phone")["syncedLabel"]!.GetValue<string>().ShouldBe("Synced 5 min ago");
        PlaceOf(page, "Never phone")["syncedLabel"].ShouldBeNull();
    }

    [Test]
    public async Task Expires_ShouldBeTheMonthsFromTheMomentYouLook()
    {
        const string EMAIL = "expires-look@example.test";
        await ReadyPersonAsync(EMAIL, months: 6);
        using var person = ClientFor(EMAIL);
        (await person.GetAsync("/api/me")).EnsureSuccessStatusCode();

        var page = await PageOfAsync(person);

        page["profile"]!["expiresLabel"]!.GetValue<string>().ShouldBe(
            "Deleted on 2 Jul 2026 if you don't sign in before then · Voice profiles and the law");
    }

    [Test]
    public async Task Deleted_AfterASwitchOff_ShouldSayWhen()
    {
        const string EMAIL = "deleted-label@example.test";
        await Voice.SetSwitchAsync(on: true);
        await TestUsers.ApprovedAsync(EMAIL);
        await Voice.SeedEventAsync(EMAIL, VoiceEventKind.DeletedBySwitchOff, new DateTimeOffset(2026, 12, 8, 9, 0, 0, TimeSpan.Zero));

        var page = await PageOfAsync(ClientFor(EMAIL));

        page["deletedLabel"]!.GetValue<string>().ShouldBe("Your server's admin turned voice profiles off on 8 Dec 2026, which deleted every voice print.");
    }

    [Test]
    public async Task Retention_ShouldUseTheSetMonths()
    {
        await Voice.SetSwitchAsync(on: true, months: 1);
        var one = await PageOfAsync(ClientFor(await TestUsers.ApprovedAsync("retention-one@example.test")));
        await Voice.SetSwitchAsync(on: true, months: 7);
        var seven = await PageOfAsync(ClientFor("retention-one@example.test"));

        one["retentionLabel"]!.GetValue<string>().ShouldBe("Deleted automatically if you don't sign in for 1 month.");
        seven["retentionLabel"]!.GetValue<string>().ShouldBe("Deleted automatically if you don't sign in for 7 months.");
    }
}
