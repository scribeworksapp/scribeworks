using System.Buffers.Binary;
using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.VoiceProfiles.Admin;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Tests.VoiceProfiles.Kit;
using static ScribeWorks.WebApi.Tests.VoiceProfiles.Journey.JourneySteps;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Journey;

// The server side of SCR-1027 from the first switch to the last sweep, through the HTTP surface, with fakes for the engine. The
// speaker job's scripted voices put the owner (voice 5) on speaker 1. VoiceKit reads what no response shows and sets past times.
[TestFixture]
public class VoiceJourneyTests : VoiceJourneyFixture
{
    // Three lines: clusters 7, 3 and 5, which the saving step numbers 1, 2 and 3.
    private static readonly SpeakerTurn[] ThreeVoices = [new(0, 4200, 7), new(4200, 9800, 3), new(3_722_000, 3_723_000, 5)];

    [SetUp]
    public void ScriptTheRun()
    {
        Diarizer.Script(ThreeVoices);
        Diarizer.ScriptVoices((7, OwnerVoice(5)), (3, OtherVoice(10)), (5, OtherVoice(11)));
    }

    [Test]
    public async Task Journey_SwitchOnEnrolMatchDeclineRedoDeleteSwitchOff_ShouldHoldAtEveryStep()
    {
        const string OWNER = "journey-owner@example.test";
        const string VIEWER = "journey-viewer@example.test";
        const string NEW_POLICY = "https://example.test/retention-policy-v2";
        var owner = await PersonAsync(OWNER);
        var viewer = await PersonAsync(VIEWER);

        // The admin turns voice profiles on with a URL and the checklist.
        (await Client.PutAsJsonAsync(ADMIN, new { enabled = true, policyUrl = POLICY_URL, checklist = true, unusedMonths = 12 })).EnsureSuccessStatusCode();
        (await Voice.ReadSwitchAsync()).ShouldBe(new SwitchRead(true, 12, POLICY_URL));
        (await PageAsync(owner))["state"]!.GetValue<string>().ShouldBe("none");

        // The person signs, sends three parts, makes the profile and tries it.
        await MakeProfileAsync(owner, first: 5);
        var page = await PageAsync(owner);
        page["state"]!.GetValue<string>().ShouldBe("ready");
        var first = (await Voice.ReadVoiceAsync(OWNER)).Profile!;
        first.Print.ShouldBe(FakeVoiceEmbedder.PrintOf(5));
        first.ModelSha.ShouldBe(SpeakerModels.EMBEDDING_SHA);
        (await Voice.ReadVoiceAsync(OWNER)).Chunks.ShouldBeEmpty();
        using var tried = await owner.PostAsync($"{PAGE}/test", Audio(FakeEnrolmentAudio.BytesOf(5f, 0f, 0f)));
        tried.EnsureSuccessStatusCode();
        (await JsonOf(tried))!["strength"]!.GetValue<string>().ShouldBe("strong");

        // They upload a recording: the owner is on speaker 1, Matched and named. A person it is shared with sees no match.
        var recording = await CreateAsync(owner, NewRequest("journey-recording"));
        (await PutAudioAsync(owner, recording, new byte[2048])).EnsureSuccessStatusCode();
        await WaitUntilDoneAsync(owner, recording);
        var ownerName = await NameOfAsync(owner);
        var matched = (await Voice.ReadSpeakerMatchesAsync(recording)).Single(r => r.Number == 1);
        matched.VoiceMatch.ShouldBe(VoiceMatch.Matched);
        matched.Name.ShouldBe(ownerName);
        matched.VoiceScore.ShouldNotBeNull().ShouldBe(1.0, 1e-6);
        matched.VoiceModelSha.ShouldBe(SpeakerModels.EMBEDDING_SHA);
        var seenByOwner = await SpeakersOfAsync(owner, recording);
        RowOf(seenByOwner, 1)["match"]!.GetValue<string>().ShouldBe("matched");
        RowOf(seenByOwner, 1)["name"]!.GetValue<string>().ShouldBe(ownerName);
        RowOf(seenByOwner, 2)["match"].ShouldBeNull();
        (await ShareAsync(owner, recording, await UserIdOfAsync(owner, VIEWER))).EnsureSuccessStatusCode();
        var seenByViewer = await SpeakersOfAsync(viewer, recording);
        seenByViewer["rows"]!.AsArray().Count.ShouldBe(3);
        seenByViewer["rows"]!.AsArray().ShouldAllBe(r => r!["match"] == null);

        // "Not me", then Identify again keeping fixes: the speaker stays Declined and nobody else takes the name.
        (await SayIsMeAsync(owner, recording, 1, isMe: false)).EnsureSuccessStatusCode();
        (await Voice.ReadSpeakerMatchesAsync(recording)).Single(r => r.Number == 1).VoiceMatch.ShouldBe(VoiceMatch.Declined);
        (await owner.PostAsJsonAsync($"/api/recordings/{recording}/speakers/identify", new { keepFixes = true, expectedSpeakers = (int?)null })).EnsureSuccessStatusCode();
        await WaitUntilDoneAsync(owner, recording);
        var declined = await Voice.ReadSpeakerMatchesAsync(recording);
        declined.Single(r => r.Number == 1).VoiceMatch.ShouldBe(VoiceMatch.Declined);
        declined.ShouldNotContain(r => r.VoiceMatch == VoiceMatch.Matched);
        declined.ShouldNotContain(r => r.Name == ownerName);
        RowOf(await SpeakersOfAsync(owner, recording), 1)["match"].ShouldBeNull();

        // The owner's phone downloads the print.
        using var phone = await PhoneOfAsync(OWNER);
        var downloaded = await PhoneAsync(phone);
        downloaded["state"]!.GetValue<string>().ShouldBe("ready");
        downloaded["version"]!.GetValue<string>().ShouldBe(first.Id.ToString("N"));
        PrintOf(downloaded).ShouldBe(FakeVoiceEmbedder.PrintOf(5));

        // The admin changes the policy URL: the page asks for consent and the phone gets nothing.
        (await PhoneAsync(phone, have: first.Id.ToString("N")))["state"]!.GetValue<string>().ShouldBe("ready");
        (await Client.PutAsJsonAsync(ADMIN, new { policyUrl = NEW_POLICY, checklist = true })).EnsureSuccessStatusCode();
        (await PageAsync(owner))["state"]!.GetValue<string>().ShouldBe("needs_consent");
        (await PhoneAsync(phone, have: first.Id.ToString("N")))["state"]!.GetValue<string>().ShouldBe("none");

        // They sign again and make the profile again: the phone's version changes.
        await MakeProfileAsync(owner, first: 5);
        (await PageAsync(owner))["state"]!.GetValue<string>().ShouldBe("ready");
        var second = (await Voice.ReadVoiceAsync(OWNER)).Profile!;
        second.Id.ShouldNotBe(first.Id);
        var remade = await PhoneAsync(phone, have: first.Id.ToString("N"));
        remade["state"]!.GetValue<string>().ShouldBe("ready");
        remade["version"]!.GetValue<string>().ShouldBe(second.Id.ToString("N"));
        (await PhoneAsync(phone, have: second.Id.ToString("N")))["version"]!.GetValue<string>().ShouldBe(second.Id.ToString("N"));

        // Delete: the phone gets none, and the page lists that phone as holding a copy it will drop.
        using var deleted = await owner.DeleteAsync(PAGE);
        deleted.EnsureSuccessStatusCode();
        (await PhoneAsync(phone, have: second.Id.ToString("N")))["state"]!.GetValue<string>().ShouldBe("none");
        var afterDelete = await PageAsync(owner);
        afterDelete["state"]!.GetValue<string>().ShouldBe("none");
        afterDelete["places"]!.AsArray().Single(p => p!["name"]!.GetValue<string>() == "Pixel 9")!["stateLabel"]!.GetValue<string>().ShouldBe("Removes it at next sync");
        (await Voice.ReadVoiceAsync(OWNER)).Profile.ShouldBeNull();

        // Make it again, leave one part pending, then the admin turns voice profiles off: no print and no part is left.
        await MakeProfileAsync(owner, first: 5);
        var pending = await SignAfterAMinuteAsync(owner);
        using var part = await owner.PostAsync($"{PAGE}/chunks?consentId={pending}&step=1", Audio(FakeEnrolmentAudio.BytesOf(5f, 0f, 0f)));
        part.EnsureSuccessStatusCode();
        (await Voice.ReadVoiceAsync(OWNER)).Chunks.ShouldHaveSingleItem();
        Clock.Advance(TimeSpan.FromMinutes(1));
        (await Client.PutAsJsonAsync(ADMIN, new { enabled = false, confirm = "DELETE" })).EnsureSuccessStatusCode();
        var off = await Voice.ReadVoiceAsync(OWNER);
        off.Profile.ShouldBeNull();
        off.Chunks.ShouldBeEmpty();
        off.Events.ShouldContain(e => e.Kind == VoiceEventKind.DeletedBySwitchOff);
        (await PageAsync(owner))["state"]!.GetValue<string>().ShouldBe("off");

        // Back on, the page says what the switch-off deleted.
        (await Client.PutAsJsonAsync(ADMIN, new { enabled = true, policyUrl = NEW_POLICY, checklist = true, unusedMonths = 12 })).EnsureSuccessStatusCode();
        var backOn = await PageAsync(owner);
        backOn["state"]!.GetValue<string>().ShouldBe("none");
        backOn["deletedLabel"]!.GetValue<string>().ShouldContain("turned voice profiles off");

        // Make it again, then the admin rejects the person: the print and the part go at once, before any sweep round.
        await MakeProfileAsync(owner, first: 5);
        var lastPending = await SignAfterAMinuteAsync(owner);
        using var lastPart = await owner.PostAsync($"{PAGE}/chunks?consentId={lastPending}&step=2", Audio(FakeEnrolmentAudio.BytesOf(5f, 0f, 0f)));
        lastPart.EnsureSuccessStatusCode();
        (await Voice.ReadVoiceAsync(OWNER)).Profile.ShouldNotBeNull();
        using var rejected = await Client.PostAsync($"/api/admin/people/{await IdOfAsync(OWNER)}/reject", null);
        rejected.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var gone = await Voice.ReadVoiceAsync(OWNER);
        gone.Profile.ShouldBeNull();
        gone.Chunks.ShouldBeEmpty();
        gone.Events.Count(e => e.Kind == VoiceEventKind.RemovedWithAccount).ShouldBe(1);
    }

    [Test]
    public async Task Journey_LookingAtThePage_ShouldCountAsSeen()
    {
        const string EMAIL = "journey-seen@example.test";
        var person = await PersonAsync(EMAIL);
        var now = Clock.GetUtcNow();
        var lastSeen = now.AddMonths(-3);
        await Voice.SetSwitchAsync(on: true, months: 12);
        await Voice.SeedProfileAsync(EMAIL, FakeVoiceEmbedder.PrintOf(5), SpeakerModels.EMBEDDING_SHA, createdAt: now.AddMonths(-6));
        await Voice.SetLastSeenAsync(EMAIL, lastSeen);

        // The page itself is not a look: the date still counts from the last sighting.
        var before = await PageAsync(person);
        before["profile"]!["expiresLabel"]!.GetValue<string>().ShouldBe(ExpiresLabel(lastSeen.AddMonths(12)));
        (await Voice.ReadVoiceAsync(EMAIL)).LastSeenAt.ShouldBe(lastSeen);

        // The SPA's session check is: it counts, and the page then counts from now.
        (await person.GetAsync("/api/me")).EnsureSuccessStatusCode();
        var after = await PageAsync(person);
        after["profile"]!["expiresLabel"]!.GetValue<string>().ShouldBe(ExpiresLabel(now.AddMonths(12)));
        (await Voice.ReadVoiceAsync(EMAIL)).LastSeenAt.ShouldBe(now);
    }

    [Test]
    public async Task Journey_UnseenPastTheMonths_ShouldBeSweptWithExpired()
    {
        // The brief says to make the profile again through the API here, but a profile made now was created now, and the sweep
        // keeps a profile until the later of its creation and its owner's last sighting is past the months. So both are set back.
        const string GONE = "journey-unseen@example.test";
        const string KEPT = "journey-unseen-kept@example.test";
        await Voice.SetSwitchAsync(on: true, months: 12);
        var thirteen = Clock.GetUtcNow().AddMonths(-13);
        var six = Clock.GetUtcNow().AddMonths(-6);
        foreach (var (email, then) in new[] { (GONE, thirteen), (KEPT, six) })
        {
            await TestUsers.ApprovedAsync(email);
            await Voice.SeedProfileAsync(email, FakeVoiceEmbedder.PrintOf(5), SpeakerModels.EMBEDDING_SHA, createdAt: then);
            await Voice.SetLastSeenAsync(email, then);
        }

        // Nobody sends a request as either person. One sweep period passes on the clock.
        Clock.Advance(VoiceSweep.PERIOD);

        var swept = await PollForAsync(() => Voice.ReadVoiceAsync(GONE), r => r.Profile == null, "the sweep never deleted the unseen profile");
        swept.Events.Count(e => e.Kind == VoiceEventKind.Expired).ShouldBe(1);
        var kept = await Voice.ReadVoiceAsync(KEPT);
        kept.Profile.ShouldNotBeNull("a profile unseen for 6 months is kept");
        kept.Events.ShouldNotContain(e => e.Kind == VoiceEventKind.Expired);
    }

    private static string ExpiresLabel(DateTimeOffset on)
        => $"Deleted on {on.ToString("d MMM yyyy", CultureInfo.InvariantCulture)} if you don't sign in before then · Voice profiles and the law";

    private static float[] PrintOf(JsonNode download)
    {
        var bytes = Convert.FromBase64String(download["print"]!.GetValue<string>());
        return [.. Enumerable.Range(0, bytes.Length / sizeof(float)).Select(i => BinaryPrimitives.ReadSingleLittleEndian(bytes.AsSpan(i * sizeof(float))))];
    }

    private async Task<Guid> IdOfAsync(string email)
    {
        var body = (await Client.GetFromJsonAsync<JsonNode>("/api/admin/people"))!;
        var row = body["people"]!.AsArray().Single(r => string.Equals(r!["email"]!.GetValue<string>(), email, StringComparison.OrdinalIgnoreCase))!;
        return Guid.Parse(row["id"]!.GetValue<string>());
    }
}
