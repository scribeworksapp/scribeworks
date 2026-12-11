using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.VoiceProfiles;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Admin;

// The admin switch: what each request shape does, what it refuses, and that it never names a person.
[TestFixture]
public class AdminTests : AdminFixture
{
    private const string ADMIN = "admin@example.test";

    [Test]
    public async Task On_WithoutUrl_ShouldBe400PolicyUrlRequired()
    {
        foreach (var url in new object?[] { null, "", "not a url", "ftp://example.test/policy", $"https://example.test/{new string('a', 500)}" })
        {
            var response = await PutAsync(new { enabled = true, policyUrl = url, checklist = true, unusedMonths = 12 });

            response.StatusCode.ShouldBe(HttpStatusCode.BadRequest, $"{url}");
            (await ErrorOfAsync(response)).ShouldBe("policy_url_required", $"{url}");
        }

        (await Voice.ReadSwitchAsync()).Enabled.ShouldBeFalse();
    }

    [Test]
    public async Task On_WithoutChecklist_ShouldBe400ChecklistRequired()
    {
        foreach (var checklist in new bool?[] { null, false })
        {
            var response = await PutAsync(new { enabled = true, policyUrl = POLICY_URL, checklist, unusedMonths = 12 });

            response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
            (await ErrorOfAsync(response)).ShouldBe("checklist_required");
        }

        (await Voice.ReadSwitchAsync()).Enabled.ShouldBeFalse();
    }

    [Test]
    public async Task On_ShouldWriteSwitchedOnAndFillBothLabels()
    {
        var before = await EventCountAsync(ADMIN, VoiceEventKind.SwitchedOn);

        var response = await PutAsync(new { enabled = true, policyUrl = POLICY_URL, checklist = true, unusedMonths = 6 });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var view = (await response.Content.ReadFromJsonAsync<JsonNode>())!;
        var name = (await Client.GetFromJsonAsync<JsonNode>("/api/me"))!["name"]!.GetValue<string>();
        var on = Clock.GetUtcNow().UtcDateTime;
        view["enabled"]!.GetValue<bool>().ShouldBeTrue();
        view["unusedMonths"]!.GetValue<int>().ShouldBe(6);
        view["policyUrl"]!.GetValue<string>().ShouldBe(POLICY_URL);
        view["turnedOnLabel"]!.GetValue<string>().ShouldBe($"Turned on by {name}, {on:ddd d MMM yyyy}");
        view["checklistLabel"]!.GetValue<string>().ShouldBe($"Ticked by {name}, {on:d MMM yyyy}");
        (await Voice.ReadSwitchAsync()).ShouldBe(new(true, 6, POLICY_URL));
        var events = (await Voice.ReadVoiceAsync(ADMIN)).Events.Where(e => e.Kind == VoiceEventKind.SwitchedOn).ToList();
        events.Count.ShouldBe(before + 1);
        events[^1].PolicyUrl.ShouldBe(POLICY_URL);
    }

    [Test]
    public async Task On_WhenKeyStoreNotReady_ShouldBe409VoiceKeysMissingAndStayOff()
    {
        using var app = await KeysMissingApp.StartAsync();

        var refused = await app.PutAsync(new { enabled = true, policyUrl = POLICY_URL, checklist = true, unusedMonths = 12 });
        var months = await app.PutAsync(new { unusedMonths = 6 });

        refused.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await ErrorOfAsync(refused)).ShouldBe("voice_keys_missing");
        months.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await app.Kit.ReadSwitchAsync()).ShouldBe(new(false, 6, null));
        (await app.Kit.ReadVoiceAsync(ADMIN)).Events.ShouldNotContain(e => e.Kind == VoiceEventKind.SwitchedOn);
    }

    [Test]
    public async Task NewUrlWhileOn_ShouldNeedTheChecklistWriteSwitchedOnAndMakeProfilesNeedConsent()
    {
        (await PutAsync(new { enabled = true, policyUrl = POLICY_URL, checklist = true, unusedMonths = 12 })).EnsureSuccessStatusCode();
        var person = await EnrolledAsync("new-url@example.test");
        var bystander = await TestUsers.ApprovedAsync("new-url-bystander@example.test");
        var personId = await IdOfAsync(person);
        var bystanderId = await IdOfAsync(bystander);
        var before = await EventCountAsync(ADMIN, VoiceEventKind.SwitchedOn);
        var told = AccountChangedCount(personId);
        var toldBystander = AccountChangedCount(bystanderId);
        const string NEW_URL = "https://example.test/retention-policy-v2";

        var noTick = await PutAsync(new { policyUrl = NEW_URL });
        var ticked = await PutAsync(new { policyUrl = NEW_URL, checklist = true });

        noTick.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorOfAsync(noTick)).ShouldBe("checklist_required");
        ticked.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await Voice.ReadSwitchAsync()).ShouldBe(new(true, 12, NEW_URL));
        var events = (await Voice.ReadVoiceAsync(ADMIN)).Events.Where(e => e.Kind == VoiceEventKind.SwitchedOn).ToList();
        events.Count.ShouldBe(before + 1);
        events[^1].PolicyUrl.ShouldBe(NEW_URL);
        var read = await Voice.ReadVoiceAsync(person);
        read.Profile.ShouldNotBeNull();
        var consentedUrl = read.Events.Single(e => e.Kind == VoiceEventKind.Consented).PolicyUrl;
        var stored = new VoiceProfile { ModelSha = SpeakerModels.EMBEDDING_SHA, Print = [], ConsentVersion = read.Profile.ConsentVersion };
        VoiceProfileRules.StateOf(stored, consentedUrl, NEW_URL, read.Profile.ConsentVersion, SpeakerModels.EMBEDDING_SHA, printReadable: true).ShouldBe(VoiceProfileRules.NEEDS_CONSENT);
        AccountChangedCount(personId).ShouldBe(told + 1);
        AccountChangedCount(bystanderId).ShouldBe(toldBystander);
    }

    [Test]
    public async Task NewUrlWhileOff_ShouldBe400InvalidRequest()
    {
        var response = await PutAsync(new { policyUrl = POLICY_URL, checklist = true });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorOfAsync(response)).ShouldBe("invalid_request");
    }

    [Test]
    public async Task Off_WithoutDelete_ShouldBe400ConfirmRequired()
    {
        await Voice.SetSwitchAsync(on: true, months: 12, policyUrl: POLICY_URL);
        var person = await EnrolledAsync("off-no-confirm@example.test");

        foreach (var confirm in new string?[] { null, "delete", "YES" })
        {
            var response = await PutAsync(new { enabled = false, confirm });

            response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
            (await ErrorOfAsync(response)).ShouldBe("confirm_required");
        }

        (await Voice.ReadSwitchAsync()).Enabled.ShouldBeTrue();
        (await Voice.ReadVoiceAsync(person)).Profile.ShouldNotBeNull();
    }

    [Test]
    public async Task Off_ShouldHardDeleteEveryProfileAndPartAndWriteEvents()
    {
        await Voice.SetSwitchAsync(on: true, months: 12, policyUrl: POLICY_URL);
        var first = await EnrolledAsync("off-first@example.test");
        var second = await EnrolledAsync("off-second@example.test");
        var partsOnly = await TestUsers.ApprovedAsync("off-parts@example.test");
        await Voice.SeedChunkAsync(first, (await Voice.ReadVoiceAsync(first)).Profile!.ConsentId, 1, PRINT, 8000);
        await Voice.SeedChunkAsync(partsOnly, await Voice.SeedEventAsync(partsOnly, VoiceEventKind.Consented, Clock.GetUtcNow()), 1, PRINT, 8000);
        var switchedOff = await EventCountAsync(ADMIN, VoiceEventKind.SwitchedOff);
        var firstId = await IdOfAsync(first);
        var partsOnlyId = await IdOfAsync(partsOnly);
        var told = AccountChangedCount(firstId);
        var toldPartsOnly = AccountChangedCount(partsOnlyId);

        var response = await PutAsync(new { enabled = false, confirm = "DELETE" });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await Voice.ReadSwitchAsync()).Enabled.ShouldBeFalse();
        foreach (var email in new[] { first, second, partsOnly })
        {
            var read = await Voice.ReadVoiceAsync(email);
            read.Profile.ShouldBeNull(email);
            read.Chunks.ShouldBeEmpty(email);
        }

        (await EventCountAsync(first, VoiceEventKind.DeletedBySwitchOff)).ShouldBe(1);
        (await EventCountAsync(second, VoiceEventKind.DeletedBySwitchOff)).ShouldBe(1);
        (await EventCountAsync(partsOnly, VoiceEventKind.DeletedBySwitchOff)).ShouldBe(0);
        (await EventCountAsync(ADMIN, VoiceEventKind.SwitchedOff)).ShouldBe(switchedOff + 1);
        AccountChangedCount(firstId).ShouldBe(told + 1);
        AccountChangedCount(partsOnlyId).ShouldBe(toldPartsOnly);
    }

    [Test]
    public async Task Off_WhenAlreadyOff_ShouldWriteNothing()
    {
        var person = await EnrolledAsync("already-off@example.test");
        var personId = await IdOfAsync(person);
        var switchedOff = await EventCountAsync(ADMIN, VoiceEventKind.SwitchedOff);
        var told = AccountChangedCount(personId);

        var response = await PutAsync(new { enabled = false, confirm = "DELETE" });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await EventCountAsync(ADMIN, VoiceEventKind.SwitchedOff)).ShouldBe(switchedOff);
        (await EventCountAsync(person, VoiceEventKind.DeletedBySwitchOff)).ShouldBe(0);
        AccountChangedCount(personId).ShouldBe(told);
    }

    [Test]
    public async Task Months_0Or25_ShouldBe400InvalidRequest()
    {
        foreach (var months in new[] { 0, 25 })
        {
            var response = await PutAsync(new { unusedMonths = months });

            response.StatusCode.ShouldBe(HttpStatusCode.BadRequest, $"{months}");
            (await ErrorOfAsync(response)).ShouldBe("invalid_request", $"{months}");
        }

        (await Voice.ReadSwitchAsync()).Months.ShouldBe(12);
    }

    [Test]
    public async Task Months_Alone_ShouldChangeOnlyMonths()
    {
        (await PutAsync(new { enabled = true, policyUrl = POLICY_URL, checklist = true, unusedMonths = 12 })).EnsureSuccessStatusCode();
        var person = await EnrolledAsync("months-only@example.test");
        var personId = await IdOfAsync(person);
        var switchedOn = await EventCountAsync(ADMIN, VoiceEventKind.SwitchedOn);
        var told = AccountChangedCount(personId);

        var response = await PutAsync(new { unusedMonths = 24 });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await Voice.ReadSwitchAsync()).ShouldBe(new(true, 24, POLICY_URL));
        (await EventCountAsync(ADMIN, VoiceEventKind.SwitchedOn)).ShouldBe(switchedOn);
        (await Voice.ReadVoiceAsync(person)).Profile.ShouldNotBeNull();
        AccountChangedCount(personId).ShouldBe(told);
    }

    [Test]
    public async Task Admin_WhenNotAdmin_ShouldBe403()
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("admin-voice-member@example.test"));

        (await member.GetAsync("/api/admin/voice-profiles")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await member.PutAsJsonAsync("/api/admin/voice-profiles", new { enabled = false, confirm = "DELETE" })).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await Voice.ReadSwitchAsync()).Months.ShouldBe(12);
    }

    [Test]
    public async Task View_ShouldNeverNameAPersonWithAProfile()
    {
        await Voice.SetSwitchAsync(on: true, months: 12, policyUrl: POLICY_URL);
        var emails = new[] { "lena.voss@example.test", "omar.haddad@example.test" };
        foreach (var email in emails)
        {
            await EnrolledAsync(email);
        }

        var text = (await GetViewAsync()).ToJsonString();

        text.ShouldContain("2 people have a voice profile");
        foreach (var email in emails)
        {
            text.ShouldNotContain(email, Case.Insensitive);
            text.ShouldNotContain(email.Split('@')[0], Case.Insensitive);
        }
    }
}
