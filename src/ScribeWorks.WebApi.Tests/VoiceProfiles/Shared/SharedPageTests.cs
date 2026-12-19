using System.Text.RegularExpressions;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Page;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Shared;

[TestFixture]
public class SharedPageTests : SharedVoiceFixture
{
    private const string OWN = "Nobody else's recordings are compared with your voice.";
    private const string PAUSED = "Paused. Your admin has turned shared matching off, so you're named in your own recordings only. Your choice starts again if they turn it back on.";
    private const string CHANGED = "What you signed for everyone's recordings has changed. You're named in your own recordings only until you sign again.";

    [Test]
    public async Task Page_WhenVoiceProfilesAreOff_ShouldHaveNoChoice()
    {
        await Voice.SetSwitchAsync(on: false);
        using var person = ClientFor(await TestUsers.ApprovedAsync("shared-page-off@example.test"));

        (await PageOfAsync(person))["shared"].ShouldBeNull();
    }

    [Test]
    public async Task Page_WhenTheSwitchIsOffAndTheyNeverSigned_ShouldHaveNoChoice()
    {
        await ReadyPersonAsync("shared-page-never@example.test");
        using var person = ClientFor("shared-page-never@example.test");

        (await PageOfAsync(person))["shared"].ShouldBeNull();
    }

    [Test]
    public async Task Page_WithNoProfileAndTheSwitchOn_ShouldOfferTheChoiceAndItsConsent()
    {
        await Voice.SetSwitchAsync(on: true);
        await Voice.SetSharedAsync(on: true);
        using var person = ClientFor(await TestUsers.ApprovedAsync("shared-page-none@example.test"));

        var page = await PageOfAsync(person);

        ContractShape.AssertMatches(page, "voice-profiles/voice-profile-page-none-shared.json");
        page["state"]!.GetValue<string>().ShouldBe("none");
        page["shared"]!["state"]!.GetValue<string>().ShouldBe("own");
        page["shared"]!["consent"]!["version"]!.GetValue<string>().ShouldBe("shared-1");
    }

    [Test]
    public async Task Page_WhenReadyAndUnsigned_ShouldMatchTheOwnGoldenWithItsWords()
    {
        using var person = await ReadyOnAsync("shared-page-own@example.test");

        var page = await PageOfAsync(person);

        ContractShape.AssertMatches(page, "voice-profiles/voice-profile-page-ready-shared-own.json");
        var shared = page["shared"]!;
        shared["state"]!.GetValue<string>().ShouldBe("own");
        shared["ownLabel"]!.GetValue<string>().ShouldBe(OWN);
        shared["everyoneLabel"]!.GetValue<string>().ShouldBe("You'd be named when you speak in a colleague's recording. You sign for this first.");
        shared["noticeLabel"].ShouldBeNull();
        shared["named"].ShouldBeNull();
    }

    [Test]
    public async Task Page_WhenSigned_ShouldMatchTheEveryoneGoldenAndCountTheOtherPeople()
    {
        const string EMAIL = "shared-page-everyone@example.test";
        using var person = await ReadyOnAsync(EMAIL);
        (await SignAsync(person)).EnsureSuccessStatusCode();
        Names.SetNamed(await Voice.ReadUserIdAsync(EMAIL), NamedView(Guid.NewGuid()));

        var page = await PageOfAsync(person);

        ContractShape.AssertMatches(page, "voice-profiles/voice-profile-page-ready-shared-everyone.json");
        var shared = page["shared"]!;
        shared["state"]!.GetValue<string>().ShouldBe("everyone");
        shared["ownLabel"]!.GetValue<string>().ShouldBe(OWN);
        var people = int.Parse(Regex.Match(shared["consent"]!["paragraphs"]![2]!.GetValue<string>(), @"(\d+) people today").Groups[1].Value);
        shared["everyoneLabel"]!.GetValue<string>().ShouldBe($"Yours, and recordings made by the {people - 1} other people here today.");
        shared["noticeLabel"].ShouldBeNull();
        shared["named"]!["label"]!.GetValue<string>().ShouldBe("Named in 14 colleagues' recordings");
    }

    [Test]
    public async Task Page_WhenSignedAndTheSwitchIsOff_ShouldBePausedWithTheNoticeAndMatchTheGolden()
    {
        const string EMAIL = "shared-page-paused@example.test";
        using var person = await ReadyOnAsync(EMAIL);
        (await SignAsync(person)).EnsureSuccessStatusCode();
        await Voice.SetSharedAsync(on: false);

        var page = await PageOfAsync(person);

        ContractShape.AssertMatches(page, "voice-profiles/voice-profile-page-ready-shared-paused.json");
        page["shared"]!["state"]!.GetValue<string>().ShouldBe("paused");
        page["shared"]!["noticeLabel"]!.GetValue<string>().ShouldBe(PAUSED);
    }

    [Test]
    public async Task Page_WhenTheyStoodUnderAnotherSharedVersion_ShouldBeNeedsConsentWithTheNotice()
    {
        const string EMAIL = "shared-page-version@example.test";
        await Voice.SetSwitchAsync(on: true);
        await Voice.SetSharedAsync(on: true);
        await TestUsers.ApprovedAsync(EMAIL);
        await Voice.SeedSharedProfileAsync(EMAIL, FakeVoiceEmbedder.PrintOf(1), Embedder.ModelSha, sharedVersion: "shared-0");
        using var person = ClientFor(EMAIL);

        var shared = (await PageOfAsync(person))["shared"]!;

        shared["state"]!.GetValue<string>().ShouldBe("needs_consent");
        shared["noticeLabel"]!.GetValue<string>().ShouldBe(CHANGED);
        shared["everyoneLabel"]!.GetValue<string>().ShouldBe("You'd be named when you speak in a colleague's recording. You sign for this first.");
    }

    [Test]
    public async Task Page_WhenTheAdminChangedThePolicyLink_ShouldBeNeedsConsentEvenWhileTheSwitchIsOff()
    {
        const string EMAIL = "shared-page-policy@example.test";
        using var person = await ReadyOnAsync(EMAIL);
        (await SignAsync(person)).EnsureSuccessStatusCode();
        await Voice.SetSwitchAsync(on: true, policyUrl: "https://example.com/other-policy");
        await Voice.SetSharedAsync(on: false);

        var shared = (await PageOfAsync(person))["shared"]!;

        shared["state"]!.GetValue<string>().ShouldBe("needs_consent");
        shared["noticeLabel"]!.GetValue<string>().ShouldBe(CHANGED);
        shared["consent"]!["policyUrl"]!.GetValue<string>().ShouldBe("https://example.com/other-policy");
    }

    [Test]
    public async Task Page_ShouldCarryTheNamedViewInEveryStateWhileAMatchStands()
    {
        const string EMAIL = "shared-page-named@example.test";
        using var person = await ReadyOnAsync(EMAIL);
        Names.SetNamed(await Voice.ReadUserIdAsync(EMAIL), NamedView(Guid.NewGuid()));

        var own = (await PageOfAsync(person))["shared"]!;
        (await SignAsync(person)).EnsureSuccessStatusCode();
        await Voice.SetSharedAsync(on: false);
        var paused = (await PageOfAsync(person))["shared"]!;

        own["state"]!.GetValue<string>().ShouldBe("own");
        own["named"]!["recordings"]!.AsArray().Count.ShouldBe(1);
        paused["state"]!.GetValue<string>().ShouldBe("paused");
        paused["named"]!["detailLabel"]!.GetValue<string>().ShouldStartWith("Made by 4 people");
    }

    [Test]
    public async Task Page_ShouldWordTheConsentWithTheAdminsPlacesAndThePolicyLink()
    {
        using var person = await ReadyOnAsync("shared-page-places@example.test");
        await Voice.SetSharedAsync(on: true, "Singapore", "Bavaria");

        var consent = (await PageOfAsync(person))["shared"]!["consent"]!;

        consent["residenceLabel"]!.GetValue<string>().ShouldBe("I live and work outside Singapore or Bavaria, and I'll go back to My recordings only if that changes");
        consent["policyUrl"]!.GetValue<string>().ShouldBe(Kit.VoiceKit.DEFAULT_POLICY_URL);
    }

    [Test]
    public async Task Page_ShouldSayWhenYouSignedForBothAtTheSameTimeAndWhenLater()
    {
        const string EMAIL = "shared-page-label@example.test";
        using var person = await ReadyOnAsync(EMAIL);
        var name = (await Voice.ReadVoiceAsync(EMAIL)).Events.Single().SignedName;
        Clock.Advance(TimeSpan.FromDays(19));

        (await SignAsync(person, SignBody(name!))).EnsureSuccessStatusCode();

        (await PageOfAsync(person))["profile"]!["consentLabel"]!.GetValue<string>()
            .ShouldBe($"Signed by {name} on 2 Jan 2026, and on 21 Jan 2026 for everyone's recordings");
    }
}

[TestFixture]
public class SharedLabelsTests
{
    [TestCase(0, "Yours, and recordings made by people who join later.")]
    [TestCase(-1, "Yours, and recordings made by people who join later.")]
    [TestCase(1, "Yours, and recordings made by the 1 other person here today.")]
    [TestCase(13, "Yours, and recordings made by the 13 other people here today.")]
    public void EveryoneRecordings_When0Or1Or13Others_ShouldWordThePeople(int others, string expected)
    {
        VoiceLabels.EveryoneRecordings(others).ShouldBe(expected);
    }

    [Test]
    public void Signed_WhenBothAtOnce_ShouldSayAlso()
    {
        var at = new DateTimeOffset(2026, 12, 21, 10, 30, 0, TimeSpan.Zero);
        VoiceLabels.Signed("Lena Fischer", at, at, together: true).ShouldBe("Signed by Lena Fischer on 21 Dec 2026, also for everyone's recordings");
    }

    [Test]
    public void Signed_WhenSharedLater_ShouldGiveBothDates()
    {
        var own = new DateTimeOffset(2026, 12, 6, 9, 0, 0, TimeSpan.Zero);
        var shared = new DateTimeOffset(2026, 12, 21, 10, 30, 0, TimeSpan.Zero);
        VoiceLabels.Signed("Lena Fischer", own, shared).ShouldBe("Signed by Lena Fischer on 6 Dec 2026, and on 21 Dec 2026 for everyone's recordings");
    }

    [Test]
    public void Signed_WhenNeverShared_ShouldBeTheOwnLineOnly()
    {
        VoiceLabels.Signed("Lena Fischer", new DateTimeOffset(2026, 12, 6, 9, 0, 0, TimeSpan.Zero)).ShouldBe("Signed by Lena Fischer on 6 Dec 2026");
    }
}
