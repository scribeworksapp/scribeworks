using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Shared;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Admin;

// The admin's shared matching switch and places: the three bodies, what each refuses, the events, who is told, and that the card
// holds counts only. Every test leaves both switches and the places as it found them.
[TestFixture]
public class SharedAdminTests : AdminFixture
{
    private const string ADMIN = "admin@example.test";

    private static readonly string[] PLACES = ["Singapore", "Japan"];

    [TearDown]
    public Task LeaveSharedOff() => Voice.SetSharedAsync(on: false);

    [Test]
    public async Task On_ShouldTrimDropEmptyAndRepeatedPlacesWriteTheEventAndFillTheLabels()
    {
        await ProfilesOnAsync();
        var before = await EventsAsync(VoiceEventKind.SharedSwitchedOn);

        var response = await PutSharedAsync(new { enabled = true, places = new[] { " Singapore ", "", "  ", "japan", "Japan", "SINGAPORE" }, checklist = true });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var shared = (await response.Content.ReadFromJsonAsync<JsonNode>())!["shared"]!;
        var name = (await Client.GetFromJsonAsync<JsonNode>("/api/me"))!["name"]!.GetValue<string>();
        var at = Clock.GetUtcNow().UtcDateTime;
        shared["enabled"]!.GetValue<bool>().ShouldBeTrue();
        shared["places"]!.AsArray().Select(p => p!.GetValue<string>()).ShouldBe(["Singapore", "japan"]);
        shared["coversLabel"]!.GetValue<string>().ShouldBe("Every recording on this server");
        shared["turnedOnLabel"]!.GetValue<string>().ShouldBe($"Turned on by {name}, {at:ddd d MMM yyyy}");
        shared["checklistLabel"]!.GetValue<string>().ShouldBe($"Ticked by {name}, {at:d MMM yyyy}");
        shared["checklist"]!.AsArray().Count.ShouldBe(4);
        var events = await EventsAsync(VoiceEventKind.SharedSwitchedOn);
        events.Count.ShouldBe(before.Count + 1);
        events[^1].Places.ShouldBe("Singapore\njapan");
    }

    [Test]
    public async Task Off_ShouldTurnItOffKeepThePlacesAndLogTheEvent()
    {
        await ProfilesOnAsync();
        await OnAsync();
        var before = (await EventsAsync(VoiceEventKind.SharedSwitchedOff)).Count;

        var response = await PutSharedAsync(new { enabled = false });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var shared = (await response.Content.ReadFromJsonAsync<JsonNode>())!["shared"]!;
        shared["enabled"]!.GetValue<bool>().ShouldBeFalse();
        shared["places"]!.AsArray().Select(p => p!.GetValue<string>()).ShouldBe(PLACES);
        shared["turnedOnLabel"].ShouldBeNull();
        shared["checklistLabel"].ShouldBeNull();
        shared["coversLabel"]!.GetValue<string>().ShouldEndWith("people here, and by anyone you approve later.");
        (await EventsAsync(VoiceEventKind.SharedSwitchedOff)).Count.ShouldBe(before + 1);
    }

    [Test]
    public async Task Off_WhenAlreadyOff_ShouldWriteNothing()
    {
        await ProfilesOnAsync();
        var before = (await EventsAsync(VoiceEventKind.SharedSwitchedOff)).Count;

        (await PutSharedAsync(new { enabled = false })).StatusCode.ShouldBe(HttpStatusCode.OK);

        (await EventsAsync(VoiceEventKind.SharedSwitchedOff)).Count.ShouldBe(before);
    }

    [Test]
    public async Task Places_WhileOn_ShouldChangeThemLogPlacesChangedAndTouchNobodyWhoSigned()
    {
        await ProfilesOnAsync();
        await OnAsync();
        var signer = await SignedAsync("places-signer@example.test");
        var signerId = await IdOfAsync(signer);
        var consent = await Voice.ReadSharedConsentIdAsync(signer);
        var told = AccountChangedCount(signerId);
        var before = (await EventsAsync(VoiceEventKind.SharedPlacesChanged)).Count;

        var response = await PutSharedAsync(new { places = new[] { "Singapore", "Japan", "Korea" } });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var view = (await response.Content.ReadFromJsonAsync<JsonNode>())!["shared"]!;
        view["places"]!.AsArray().Select(p => p!.GetValue<string>()).ShouldBe(["Singapore", "Japan", "Korea"]);
        var events = await EventsAsync(VoiceEventKind.SharedPlacesChanged);
        events.Count.ShouldBe(before + 1);
        events[^1].Places.ShouldBe("Singapore\nJapan\nKorea");
        AccountChangedCount(signerId).ShouldBe(told);
        (await Voice.ReadSharedConsentIdAsync(signer)).ShouldBe(consent);
        (await PrintsOfAsync()).ShouldContain(p => p.UserId == signerId);
        (await EventCountAsync(signer, VoiceEventKind.SharedConsented)).ShouldBe(1);
    }

    [Test]
    public async Task Places_WhenUnchanged_ShouldWriteNoEvent()
    {
        await ProfilesOnAsync();
        await OnAsync();
        var before = (await EventsAsync(VoiceEventKind.SharedPlacesChanged)).Count;

        (await PutSharedAsync(new { places = PLACES })).StatusCode.ShouldBe(HttpStatusCode.OK);

        (await EventsAsync(VoiceEventKind.SharedPlacesChanged)).Count.ShouldBe(before);
    }

    [Test]
    public async Task OffAndOnAgain_ShouldKeepEverySignatureWorkingAndAskNobodyToSignAgain()
    {
        await ProfilesOnAsync();
        await OnAsync();
        var signer = await SignedAsync("again-signer@example.test");
        var signerId = await IdOfAsync(signer);
        var consent = await Voice.ReadSharedConsentIdAsync(signer);
        var toldBefore = AccountChangedCount(signerId);

        (await PutSharedAsync(new { enabled = false })).EnsureSuccessStatusCode();
        var paused = await PrintsOfAsync();
        var pausedCount = (await GetViewAsync())["shared"]!["signedCount"]!.GetValue<int>();
        (await PutSharedAsync(new { enabled = true, places = PLACES, checklist = true })).EnsureSuccessStatusCode();

        paused.ShouldBeEmpty();
        pausedCount.ShouldBe(1);
        (await Voice.ReadSharedConsentIdAsync(signer)).ShouldBe(consent);
        (await PrintsOfAsync()).ShouldContain(p => p.UserId == signerId);
        (await EventCountAsync(signer, VoiceEventKind.SharedConsented)).ShouldBe(1);
        (await EventCountAsync(signer, VoiceEventKind.SharedStopped)).ShouldBe(0);
        AccountChangedCount(signerId).ShouldBe(toldBefore + 2);
    }

    [Test]
    public async Task OnAndOff_ShouldTellOnlyThePeopleWhoSigned()
    {
        await ProfilesOnAsync();
        var signer = await SignedAsync("told-signer@example.test");
        var ownOnly = await EnrolledAsync("told-own-only@example.test");
        var bystander = await TestUsers.ApprovedAsync("told-bystander@example.test");
        var signerId = await IdOfAsync(signer);
        var ownOnlyId = await IdOfAsync(ownOnly);
        var bystanderId = await IdOfAsync(bystander);

        var told = (Signer: AccountChangedCount(signerId), OwnOnly: AccountChangedCount(ownOnlyId), Bystander: AccountChangedCount(bystanderId));

        await OnAsync();
        AccountChangedCount(signerId).ShouldBe(told.Signer + 1);
        (await PutSharedAsync(new { enabled = false })).EnsureSuccessStatusCode();
        AccountChangedCount(signerId).ShouldBe(told.Signer + 2);

        AccountChangedCount(ownOnlyId).ShouldBe(told.OwnOnly);
        AccountChangedCount(bystanderId).ShouldBe(told.Bystander);
    }

    [Test]
    public async Task NewPlace_ShouldLeaveAnEarlierSignatureValid()
    {
        await ProfilesOnAsync();
        await OnAsync();
        var signer = await SignedAsync("place-signer@example.test");
        var signerId = await IdOfAsync(signer);

        (await PutSharedAsync(new { places = new[] { "Singapore", "Japan", "Brazil" } })).EnsureSuccessStatusCode();

        (await PrintsOfAsync()).ShouldContain(p => p.UserId == signerId);
        (await GetViewAsync())["shared"]!["signedCount"]!.GetValue<int>().ShouldBe(1);
    }

    [Test]
    public async Task NewPolicyAddress_ShouldStopComparingSignedPeopleUntilTheySignAgain()
    {
        await ProfilesOnAsync();
        await OnAsync();
        var signer = await SignedAsync("policy-signer@example.test");
        var signerId = await IdOfAsync(signer);
        (await PrintsOfAsync()).ShouldContain(p => p.UserId == signerId);

        (await PutAsync(new { policyUrl = "https://example.test/retention-policy-v2", checklist = true })).EnsureSuccessStatusCode();

        (await PrintsOfAsync()).ShouldBeEmpty();
        (await GetViewAsync())["shared"]!["signedCount"]!.GetValue<int>().ShouldBe(0);
    }

    [Test]
    public async Task VoiceProfilesOff_ShouldTurnSharedOffKeepThePlacesAndStayOffWhenTheyComeBack()
    {
        await ProfilesOnAsync();
        await OnAsync();
        var signer = await SignedAsync("switch-off-signer@example.test");
        var before = (await EventsAsync(VoiceEventKind.SharedSwitchedOff)).Count;

        (await PutAsync(new { enabled = false, confirm = "DELETE" })).EnsureSuccessStatusCode();

        (await GetViewAsync())["shared"].ShouldBeNull();
        (await Voice.ReadVoiceAsync(signer)).Profile.ShouldBeNull();
        (await EventsAsync(VoiceEventKind.SharedSwitchedOff)).Count.ShouldBe(before + 1);
        await ProfilesOnAsync();
        var shared = (await GetViewAsync())["shared"]!;
        shared["enabled"]!.GetValue<bool>().ShouldBeFalse();
        shared["places"]!.AsArray().Select(p => p!.GetValue<string>()).ShouldBe(PLACES);
        (await PrintsOfAsync()).ShouldBeEmpty();
    }

    [Test]
    public async Task VoiceProfilesOff_WhenSharedWasOff_ShouldLogNoSharedSwitchedOff()
    {
        await ProfilesOnAsync();
        var before = (await EventsAsync(VoiceEventKind.SharedSwitchedOff)).Count;

        (await PutAsync(new { enabled = false, confirm = "DELETE" })).EnsureSuccessStatusCode();

        (await EventsAsync(VoiceEventKind.SharedSwitchedOff)).Count.ShouldBe(before);
    }

    [Test]
    public async Task Set_WhenVoiceProfilesOff_ShouldBe409VoiceProfilesOff()
    {
        foreach (var body in new object[] { new { enabled = true, places = PLACES, checklist = true }, new { enabled = false }, new { places = PLACES } })
        {
            var response = await PutSharedAsync(body);

            response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
            (await ErrorOfAsync(response)).ShouldBe("voice_profiles_off");
        }
    }

    [Test]
    public async Task Places_WhileOff_ShouldBe409SharedMatchingOff()
    {
        await ProfilesOnAsync();

        var response = await PutSharedAsync(new { places = PLACES });

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await ErrorOfAsync(response)).ShouldBe("shared_matching_off");
    }

    [Test]
    public async Task On_WithoutTheChecklist_ShouldBe400ChecklistRequiredAndStayOff()
    {
        await ProfilesOnAsync();

        foreach (var checklist in new bool?[] { null, false })
        {
            var response = await PutSharedAsync(new { enabled = true, places = PLACES, checklist });

            response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
            (await ErrorOfAsync(response)).ShouldBe("checklist_required");
        }

        (await GetViewAsync())["shared"]!["enabled"]!.GetValue<bool>().ShouldBeFalse();
    }

    [Test]
    public async Task On_WithBadPlaces_ShouldBe400PlacesRequired()
    {
        await ProfilesOnAsync();
        var bad = new object?[]
        {
            null,
            Array.Empty<string>(),
            new[] { "", "   " },
            Enumerable.Range(0, 51).Select(i => $"Place {i}").ToArray(),
            new[] { new string('a', 61) },
        };

        foreach (var places in bad)
        {
            var response = await PutSharedAsync(new { enabled = true, places, checklist = true });

            response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
            (await ErrorOfAsync(response)).ShouldBe("places_required");
        }

        (await GetViewAsync())["shared"]!["enabled"]!.GetValue<bool>().ShouldBeFalse();
    }

    [Test]
    public async Task Places_WhileOnWithBadPlaces_ShouldBe400PlacesRequiredAndChangeNothing()
    {
        await ProfilesOnAsync();
        await OnAsync();

        foreach (var places in new object[] { Array.Empty<string>(), new[] { " " }, new[] { new string('a', 61) } })
        {
            var response = await PutSharedAsync(new { places });

            response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
            (await ErrorOfAsync(response)).ShouldBe("places_required");
        }

        (await GetViewAsync())["shared"]!["places"]!.AsArray().Select(p => p!.GetValue<string>()).ShouldBe(PLACES);
    }

    [Test]
    public async Task Set_WithAnyOtherMix_ShouldBe400InvalidRequest()
    {
        await ProfilesOnAsync();
        var mixes = new object[]
        {
            new { },
            new { checklist = true },
            new { enabled = false, places = PLACES },
            new { enabled = false, checklist = true },
            new { places = PLACES, checklist = true },
        };

        foreach (var body in mixes)
        {
            var response = await PutSharedAsync(body);

            response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
            (await ErrorOfAsync(response)).ShouldBe("invalid_request");
        }
    }

    [Test]
    public async Task Set_WhenNotAdmin_ShouldBe403()
    {
        await ProfilesOnAsync();
        using var member = ClientFor(await TestUsers.ApprovedAsync("shared-admin-member@example.test"));

        var response = await member.PutAsJsonAsync("/api/admin/voice-profiles/shared", new { enabled = true, places = PLACES, checklist = true });

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await GetViewAsync())["shared"]!["enabled"]!.GetValue<bool>().ShouldBeFalse();
    }

    [Test]
    public async Task Card_WhenVoiceProfilesOff_ShouldBeNull()
    {
        (await GetViewAsync())["shared"].ShouldBeNull();
    }

    [Test]
    public async Task Card_WhenOffWithNoPlacesSaved_ShouldShowTheDefaultList()
    {
        await ProfilesOnAsync();

        var shared = (await GetViewAsync())["shared"]!;

        shared["places"]!.AsArray().Select(p => p!.GetValue<string>()).ShouldBe(SharedPlaces.Defaults);
        shared["enabled"]!.GetValue<bool>().ShouldBeFalse();
    }

    [Test]
    public async Task Card_WithNoProfiles_ShouldSayNoOneHasOne()
    {
        await ProfilesOnAsync();

        var shared = (await GetViewAsync())["shared"]!;

        shared["signedLabel"]!.GetValue<string>().ShouldBe("No one has a voice profile yet");
        shared["signedCount"]!.GetValue<int>().ShouldBe(0);
        shared["profileCount"]!.GetValue<int>().ShouldBe(0);
    }

    [Test]
    public async Task Card_WithOneUnsignedProfile_ShouldSayItHasntSignedYet()
    {
        await ProfilesOnAsync();
        await EnrolledAsync("one-unsigned@example.test");

        var shared = (await GetViewAsync())["shared"]!;

        shared["signedLabel"]!.GetValue<string>().ShouldBe("The 1 person with a voice profile hasn't signed for this yet");
        shared["signedCount"]!.GetValue<int>().ShouldBe(0);
        shared["profileCount"]!.GetValue<int>().ShouldBe(1);
    }

    [Test]
    public async Task Card_WithOneSignedProfile_ShouldReadThe1Person()
    {
        await ProfilesOnAsync();
        await SignedAsync("one-signed@example.test");

        var shared = (await GetViewAsync())["shared"]!;

        shared["signedLabel"]!.GetValue<string>().ShouldBe("The 1 person with a voice profile signed for this");
        shared["signedCount"]!.GetValue<int>().ShouldBe(1);
    }

    [Test]
    public async Task Card_WithManyProfilesAndNoneSigned_ShouldSayNone()
    {
        await ProfilesOnAsync();
        await EnrolledAsync("many-a@example.test");
        await EnrolledAsync("many-b@example.test");
        await EnrolledAsync("many-c@example.test");

        var shared = (await GetViewAsync())["shared"]!;

        shared["signedLabel"]!.GetValue<string>().ShouldBe("None of the 3 people with a voice profile signed for this yet");
        shared["signedCount"]!.GetValue<int>().ShouldBe(0);
    }

    [Test]
    public async Task Card_WithManyProfilesAndSomeSigned_ShouldCountSignedOfAll()
    {
        await ProfilesOnAsync();
        await EnrolledAsync("some-a@example.test");
        await SignedAsync("some-b@example.test");
        await EnrolledAsync("some-c@example.test");

        var shared = (await GetViewAsync())["shared"]!;

        shared["signedLabel"]!.GetValue<string>().ShouldBe("1 of the 3 people with a voice profile signed for this");
        shared["signedCount"]!.GetValue<int>().ShouldBe(1);
        shared["profileCount"]!.GetValue<int>().ShouldBe(3);
    }

    [Test]
    public async Task Card_ShouldCountEveryoneApprovedInTheCoversLabel()
    {
        await ProfilesOnAsync();
        await TestUsers.ApprovedAsync("covers-a@example.test");
        var people = (await Client.GetFromJsonAsync<JsonNode>("/api/admin/people"))!["people"]!.AsArray()
            .Count(p => p!["state"]?.GetValue<string>() is null or "approved" or "Approved");

        var label = (await GetViewAsync())["shared"]!["coversLabel"]!.GetValue<string>();

        label.ShouldBe($"Someone who signs can be named in recordings made by any of the {people} people here, and by anyone you approve later.");
    }

    [Test]
    public async Task Card_ShouldNeverNameAPersonWithAProfile()
    {
        await ProfilesOnAsync();
        await OnAsync();
        var emails = new[] { "sam.lee.shared@example.test", "lena.fischer.shared@example.test" };
        foreach (var email in emails)
        {
            await SignedAsync(email);
        }

        var text = (await GetViewAsync())["shared"]!.ToJsonString();
        var put = await (await PutSharedAsync(new { places = new[] { "Singapore" } })).Content.ReadAsStringAsync();

        foreach (var email in emails)
        {
            text.ShouldNotContain(email, Case.Insensitive);
            text.ShouldNotContain(email.Split('@')[0], Case.Insensitive);
            put.ShouldNotContain(email.Split('@')[0], Case.Insensitive);
        }
    }

    private Task<HttpResponseMessage> PutSharedAsync(object body) => Client.PutAsJsonAsync("/api/admin/voice-profiles/shared", body);

    private async Task ProfilesOnAsync()
        => (await PutAsync(new { enabled = true, policyUrl = POLICY_URL, checklist = true, unusedMonths = 12 })).EnsureSuccessStatusCode();

    private async Task OnAsync()
        => (await PutSharedAsync(new { enabled = true, places = PLACES, checklist = true })).EnsureSuccessStatusCode();

    private async Task<string> SignedAsync(string email)
    {
        await TestUsers.ApprovedAsync(email);
        await Voice.SeedSharedProfileAsync(email, PRINT, SpeakerModels.EMBEDDING_SHA);
        return email;
    }

    private async Task<IReadOnlyList<VoiceEvent>> EventsAsync(VoiceEventKind kind)
        => (await Voice.ReadVoiceAsync(ADMIN)).Events.Where(e => e.Kind == kind).ToList();

    private async Task<IReadOnlyList<SharedPrint>> PrintsOfAsync()
    {
        using var scope = Factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<ISharedVoiceReader>().PrintsForAsync(Guid.NewGuid(), Guid.NewGuid());
    }
}
