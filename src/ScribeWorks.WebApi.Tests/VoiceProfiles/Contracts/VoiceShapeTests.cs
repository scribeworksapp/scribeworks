using System.Text.Json;
using ScribeWorks.WebApi.Features.VoiceProfiles;
using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;
using ScribeWorks.WebApi.Features.VoiceProfiles.Page;
using ScribeWorks.WebApi.Features.VoiceProfiles.Shared;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Contracts;

// V2's shapes: a filled record written as JSON has its golden's shape, and the golden read into the record and written back does too.
public class VoiceShapeTests
{
    private const string SERVER = "scribe.example.com";
    private const string CONSENT_ID = "6f1c2d3e-4a5b-4c6d-8e7f-0a1b2c3d4e5f";

    private static readonly VoiceProfileSummary Profile = new(
        "Made 6 Dec 2026",
        "Read a passage · 30 s of speech",
        "Deleted on 6 Dec 2027 if you don't sign in before then · Voice profiles and the law",
        "Signed by Lena Fischer on 6 Dec 2026");

    private static readonly VoicePlace ServerRow = new("server", "This server", false, "Has it", true, null, "");

    // The filled record has the golden's shape, and so does the golden read into the record and written back. Returns that record.
    private static T RoundTripOf<T>(string golden, T filled)
        where T : class
    {
        ContractShape.AssertMatches(JsonSerializer.SerializeToNode(filled, JsonSerializerOptions.Web), golden);
        return ContractErrors.RoundTrip<T>(golden);
    }

    private static VoiceProfilePage Page(
        string state,
        string? offLabel = null,
        string? policyUrl = "https://scribe.example.com/retention-policy",
        string? deletedLabel = null,
        VoiceProfileSummary? profile = null,
        string? remakeLabel = null,
        string? reconsentLabel = null,
        IReadOnlyList<VoicePlace>? places = null) => new(
        state,
        offLabel,
        SERVER,
        "Deleted automatically if you don't sign in for 12 months.",
        deletedLabel,
        VoiceConsentText.For(SERVER, 12, policyUrl),
        Passages.All,
        profile,
        remakeLabel,
        reconsentLabel,
        places ?? []);

    [Test]
    public void VoiceProfilePageOff_ShouldMatchItsRecord()
    {
        RoundTripOf(
            "voice-profiles/voice-profile-page-off.json",
            Page(
                "off",
                offLabel: "Voice profiles are turned off on this server.",
                deletedLabel: "Your server's admin turned voice profiles off on 8 Dec 2026, which deleted every voice print.")).ShouldNotBeNull();
    }

    [Test]
    public void VoiceProfilePageNone_ShouldMatchItsRecord()
    {
        RoundTripOf("voice-profiles/voice-profile-page-none.json", Page("none")).ShouldNotBeNull();
    }

    [Test]
    public void VoiceProfilePageReady_ShouldMatchItsRecord()
    {
        RoundTripOf(
            "voice-profiles/voice-profile-page-ready.json",
            Page(
                "ready",
                profile: Profile,
                places:
                [
                    ServerRow,
                    new VoicePlace("phone", "Pixel 9", true, "Has it", true, "Synced 2 min ago", ""),
                    new VoicePlace("phone", "Galaxy Tab", false, "Gets it at next sync", false, "Synced 3 days ago", ""),
                    new VoicePlace("phone", "iPhone 15", false, "Removes it at next sync", true, "Synced 1 h ago", ""),
                ])).ShouldNotBeNull();
    }

    [Test]
    public void VoiceProfilePageNeedsRemake_ShouldMatchItsRecord()
    {
        RoundTripOf(
            "voice-profiles/voice-profile-page-needs-remake.json",
            Page(
                "needs_remake",
                profile: Profile,
                remakeLabel: "ScribeWorks now uses a new voice model, so make your profile again.",
                places:
                [
                    ServerRow,
                    new VoicePlace("phone", "Pixel 9", true, "Removes it at next sync", true, "Synced 1 h ago", ""),
                ])).ShouldNotBeNull();
    }

    [Test]
    public void VoiceProfilePageNeedsConsent_ShouldMatchItsRecord()
    {
        RoundTripOf(
            "voice-profiles/voice-profile-page-needs-consent.json",
            Page(
                "needs_consent",
                profile: Profile,
                reconsentLabel: "What you agreed to has changed. Matching is paused until you sign again.",
                places:
                [
                    new VoicePlace("server", "This server", false, "Has it", true, null, VoiceLabels.NOT_USED_UNTIL_SIGN),
                    new VoicePlace("phone", "Pixel 9", true, "Removes it at next sync", true, "Synced 2 days ago", ""),
                ])).ShouldNotBeNull();
    }

    [Test]
    public void VoiceProfilePageReady_ShouldListThreePhonesAndGiveEveryPlaceHoldsCopy()
    {
        var page = ContractErrors.RoundTrip<VoiceProfilePage>("voice-profiles/voice-profile-page-ready.json");

        page.Places.Select(p => p.Kind).ShouldBe(["server", "phone", "phone", "phone"]);
        page.Places.Select(p => p.StateLabel).Skip(1).ShouldBe(["Has it", "Gets it at next sync", "Removes it at next sync"]);
        page.Places[0].SyncedLabel.ShouldBeNull();
    }

    [Test]
    public void ConsentRequest_ShouldMatchItsRecord()
    {
        RoundTripOf(
            "voice-profiles/consent-request.json", new ConsentRequest("1", true, "Lena Fischer", "en-GB", "web")).ShouldNotBeNull();
    }

    [Test]
    public void ConsentResponse_ShouldMatchItsRecord()
    {
        RoundTripOf("voice-profiles/consent-response.json", new ConsentResponse(Guid.Parse(CONSENT_ID))).ShouldNotBeNull();
    }

    [Test]
    public void ChunkResultAccepted_ShouldMatchItsRecord()
    {
        RoundTripOf(
            "voice-profiles/chunk-result-accepted.json", new ChunkResult(1, true, null, null, 9400, 9400, 30000, 20000, false)).ShouldNotBeNull();
    }

    [Test]
    public void ChunkResultRejected_ShouldMatchItsRecord()
    {
        RoundTripOf(
            "voice-profiles/chunk-result-rejected.json",
            new ChunkResult(2, false, ChunkReasons.TOO_QUIET, ChunkReasons.LabelOf(ChunkReasons.TOO_QUIET), 3100, 9400, 30000, 20000, false)).ShouldNotBeNull();
    }

    [Test]
    public void CreateRequest_ShouldMatchItsRecord()
    {
        RoundTripOf("voice-profiles/create-request.json", new CreateProfileRequest(Guid.Parse(CONSENT_ID))).ShouldNotBeNull();
    }

    [Test]
    public void TestResult_ShouldMatchItsRecord()
    {
        RoundTripOf("voice-profiles/test-result.json", new TestResult("strong", "Strong match")).ShouldNotBeNull();
    }

    [Test]
    public void PhoneVoiceProfileReady_ShouldMatchItsRecord()
    {
        RoundTripOf(
            "voice-profiles/phone-voice-profile-ready.json",
            new PhoneVoiceProfile("ready", "9b2f4c6e8a1d4f3b9c7e5a3d1f0b2c4e", new string('a', 64), 192, "AACAPwAAAEA=", 0.5, 0.1)).ShouldNotBeNull();
    }

    [Test]
    public void PhoneVoiceProfileNone_ShouldMatchItsRecord()
    {
        RoundTripOf(
            "voice-profiles/phone-voice-profile-none.json", new PhoneVoiceProfile("none", null, null, null, null, null, null)).ShouldNotBeNull();
    }

    [Test]
    public void PhoneVoiceProfileOff_ShouldMatchItsRecord()
    {
        RoundTripOf(
            "voice-profiles/phone-voice-profile-off.json", new PhoneVoiceProfile("off", null, null, null, null, null, null)).ShouldNotBeNull();
    }

    private static AdminVoiceView Admin(
        bool enabled = false,
        string? policyUrl = null,
        string? turnedOn = null,
        string? ticked = null,
        bool keysReady = true,
        string? keysLabel = null,
        string? unreadable = null) => new(
        enabled,
        12,
        policyUrl,
        ["We have published the retention policy above", "People here can't be made to create a profile", "We've read Voice profiles and the law"],
        "4 people have a voice profile",
        turnedOn,
        ticked,
        keysReady,
        keysLabel,
        unreadable,
        VoiceConsentText.LAW_PAGE);

    [Test]
    public void AdminVoiceView_ShouldMatchItsRecord()
    {
        RoundTripOf("voice-profiles/admin-voice-view.json", Admin()).ShouldNotBeNull();
    }

    [Test]
    public void AdminVoiceViewKeysMissing_ShouldMatchItsRecord()
    {
        RoundTripOf(
            "voice-profiles/admin-voice-view-keys-missing.json",
            Admin(keysReady: false, keysLabel: "Set SCRIBEWORKS_BLOB_S3_CONNECTION to an S3 bucket, or SCRIBEWORKS_VOICE_KEYS_DIR to a mounted folder, and restart before you turn voice profiles on.")).ShouldNotBeNull();
    }

    [Test]
    public void AdminVoiceViewUnreadable_ShouldMatchItsRecord()
    {
        RoundTripOf(
            "voice-profiles/admin-voice-view-unreadable.json",
            Admin(
                enabled: true,
                policyUrl: "https://scribe.example.com/retention-policy",
                turnedOn: "Turned on by Mara Okafor, Sat 6 Dec 2026",
                ticked: "Ticked by Mara Okafor, 6 Dec 2026",
                unreadable: "2 voice prints can't be read")).ShouldNotBeNull();
    }

    [Test]
    public void AdminVoiceViewUnreadable_ShouldSetTheLabelAndTheOthersLeaveItNull()
    {
        ContractErrors.RoundTrip<AdminVoiceView>("voice-profiles/admin-voice-view-unreadable.json").UnreadableLabel.ShouldNotBeNull();
        ContractErrors.RoundTrip<AdminVoiceView>("voice-profiles/admin-voice-view.json").UnreadableLabel.ShouldBeNull();
        ContractErrors.RoundTrip<AdminVoiceView>("voice-profiles/admin-voice-view-keys-missing.json").UnreadableLabel.ShouldBeNull();
    }

    [Test]
    public void AdminTurnOnRequest_ShouldMatchItsRecord()
    {
        RoundTripOf(
            "voice-profiles/admin-turn-on-request.json",
            new AdminVoiceRequest(true, "https://scribe.example.com/retention-policy", true, 12, null)).ShouldNotBeNull();
    }

    [Test]
    public void AdminTurnOffRequest_ShouldMatchItsRecord()
    {
        RoundTripOf(
            "voice-profiles/admin-turn-off-request.json", new AdminVoiceRequest(false, null, null, null, "DELETE")).ShouldNotBeNull();
    }

    [Test]
    public void IsMeRequest_ShouldMatchItsRecord()
    {
        RoundTripOf("voice-profiles/is-me-request.json", new IsMeRequest(true)).ShouldNotBeNull();
    }

    private const string PLACES_PHRASE = "the EU or EEA, the UK, Switzerland, Illinois, Texas, Washington or Colorado";
    private const string OWN_LABEL = "Nobody else's recordings are compared with your voice.";
    private const string EVERYONE_ON = "Yours, and recordings made by the 13 other people here today.";
    private const string EVERYONE_OFF = "You'd be named when you speak in a colleague's recording. You sign for this first.";

    private static readonly string[] Places =
        ["EU and EEA", "United Kingdom", "Switzerland", "Illinois", "Texas", "Washington", "Colorado"];

    private static readonly SharedNamedView Named = new(
        "Named in 14 colleagues' recordings",
        "Made by 4 people since 21 Dec 2026. You can open 3 of them:",
        "Also take my name off the 14 recordings where my voice was matched",
        [
            new SharedNamedRecording(Guid.Parse("0b6d2f1c-7a34-4e58-9c10-3d5e8a7f2b64"), "Product rollout: pilot moves to Monday"),
            new SharedNamedRecording(Guid.Parse("5c8e1a90-2f47-4d36-8b5a-1e9d0c7a3f28"), "Design review"),
            new SharedNamedRecording(Guid.Parse("a1f37d52-6c80-4b9e-a2d4-7e3b9c5f0d16"), "Q1 planning"),
        ]);

    private static SharedVoiceView SharedView(string state, string everyone, string? notice = null, SharedNamedView? named = null) => new(
        state,
        OWN_LABEL,
        everyone,
        notice,
        named,
        SharedConsentText.For(SERVER, 12, 14, PLACES_PHRASE, "https://scribe.example.com/retention-policy"));

    [Test]
    public void VoiceProfilePageReadyShared_ShouldMatchItsRecords()
    {
        var places = new List<VoicePlace> { ServerRow };
        var own = RoundTripOf("voice-profiles/voice-profile-page-ready-shared-own.json", Page("ready", profile: Profile, places: places) with { Shared = SharedView("own", EVERYONE_OFF) });
        var everyone = RoundTripOf(
            "voice-profiles/voice-profile-page-ready-shared-everyone.json",
            Page("ready", profile: Profile, places: places) with { Shared = SharedView("everyone", EVERYONE_ON, named: Named) });
        var paused = RoundTripOf(
            "voice-profiles/voice-profile-page-ready-shared-paused.json",
            Page("ready", profile: Profile, places: places) with
            {
                Shared = SharedView(
                    "paused",
                    EVERYONE_ON,
                    "Paused. Your admin has turned shared matching off, so you're named in your own recordings only. Your choice starts again if they turn it back on."),
            });

        own.Shared!.State.ShouldBe("own");
        own.Shared.Named.ShouldBeNull();
        everyone.Shared!.Named!.Recordings.Count.ShouldBe(3);
        paused.Shared!.NoticeLabel.ShouldNotBeNull();
    }

    [Test]
    public void VoiceProfilePageNoneShared_ShouldMatchItsRecord()
    {
        RoundTripOf("voice-profiles/voice-profile-page-none-shared.json", Page("none") with { Shared = SharedView("own", EVERYONE_OFF) }).ShouldNotBeNull();
    }

    [Test]
    public void VoiceProfilePageGoldens_WithNoSharedChoice_ShouldHoldNullShared()
    {
        foreach (var name in new[] { "off", "none", "ready", "needs-remake", "needs-consent" })
        {
            Golden.Load($"voice-profiles/voice-profile-page-{name}.json")["shared"].ShouldBeNull(name);
        }
    }

    private static AdminSharedView AdminShared(bool on) => new(
        on,
        Places,
        [
            "Our retention policy says profiles can also name people in colleagues' recordings",
            "We tell people in meetings that voices may be compared with colleagues' voice profiles",
            "We've done an impact assessment for this, or checked that we don't need one",
            "We've read the shared matching part of Voice profiles and the law",
        ],
        on ? "Every recording on this server" : "Someone who signs can be named in recordings made by any of the 14 people here, and by anyone you approve later.",
        on ? "Turned on by Mara Okafor, Mon 21 Dec 2026" : null,
        on ? "Ticked by Mara Okafor, 21 Dec 2026" : null,
        on ? "5 of the 9 people with a voice profile signed for this" : "0 of the 9 people with a voice profile signed for this",
        on ? 5 : 0,
        9);

    [Test]
    public void AdminVoiceViewShared_ShouldMatchItsRecords()
    {
        var baseView = Admin(
            enabled: true,
            policyUrl: "https://scribe.example.com/retention-policy",
            turnedOn: "Turned on by Mara Okafor, Sat 6 Dec 2026",
            ticked: "Ticked by Mara Okafor, 6 Dec 2026");

        RoundTripOf("voice-profiles/admin-voice-view-shared-off.json", baseView with { Shared = AdminShared(false) }).Shared!.Enabled.ShouldBeFalse();
        RoundTripOf("voice-profiles/admin-voice-view-shared-on.json", baseView with { Shared = AdminShared(true) }).Shared!.SignedCount.ShouldBe(5);
    }

    [Test]
    public void AdminVoiceViewsWithoutShared_ShouldHoldNullShared()
    {
        Golden.Load("voice-profiles/admin-voice-view.json")["shared"].ShouldBeNull();
        Golden.Load("voice-profiles/admin-voice-view-keys-missing.json")["shared"].ShouldBeNull();
        Golden.Load("voice-profiles/admin-voice-view-unreadable.json")["shared"].ShouldBeNull();
    }

    [Test]
    public void SharedConsentRequest_ShouldMatchItsRecord()
    {
        RoundTripOf("voice-profiles/shared-consent-request.json", new SharedConsentRequest("shared-1", true, true, "Lena Fischer", "en-GB", "web")).ShouldNotBeNull();
    }

    [Test]
    public void ConsentRequestShared_ShouldMatchItsRecord()
    {
        var request = RoundTripOf(
            "voice-profiles/consent-request-shared.json",
            new ConsentRequest("1", true, "Lena Fischer", "en-GB", "web", new SharedConsentPart("shared-1", true, true)));

        request.Shared!.LivesOutside.ShouldBeTrue();
    }

    [Test]
    public void OwnOnlyRequest_ShouldMatchItsRecord()
    {
        RoundTripOf("voice-profiles/own-only-request.json", new OwnOnlyRequest(true)).RemoveNames.ShouldBeTrue();
    }

    [Test]
    public void AdminSharedRequests_ShouldMatchTheirRecords()
    {
        RoundTripOf("voice-profiles/admin-shared-turn-on-request.json", new AdminSharedRequest(true, Places, true)).ShouldNotBeNull();
        RoundTripOf("voice-profiles/admin-shared-turn-off-request.json", new AdminSharedRequest(false, null, null)).ShouldNotBeNull();
        RoundTripOf("voice-profiles/admin-shared-places-request.json", new AdminSharedRequest(null, [.. Places, "Singapore"], null)).ShouldNotBeNull();
    }

    [Test]
    public void ConsentRecordGolden_ShouldHaveOneEventPerLine()
    {
        var lines = Golden.LoadText("voice-profiles/consent-record.txt").Split('\n', StringSplitOptions.RemoveEmptyEntries);

        lines[0].ShouldBe(ConsentRecordLine.Header);
        lines.Length.ShouldBe(3);
        lines.Skip(1).Select(ConsentRecordLine.Parse).ShouldAllBe(row => row.SignedName == "Lena Fischer" && row.LivesOutside == null);
    }

    [Test]
    public void ConsentRecordSharedGolden_ShouldHoldTheSharedLineWithItsPlaces()
    {
        var lines = Golden.LoadText("voice-profiles/consent-record-shared.txt").Split('\n', StringSplitOptions.RemoveEmptyEntries);

        lines[0].ShouldBe(ConsentRecordLine.Header);
        var rows = lines.Skip(1).Select(ConsentRecordLine.Parse).ToList();
        rows.Select(r => r.LivesOutside).ShouldBe([null, null, string.Join("; ", Places)]);
        rows[2].ConsentVersion.ShouldBe(SharedConsentText.Version);
        lines.Skip(1).Select(ConsentRecordLine.Parse).Select(ConsentRecordLine.Format).ShouldBe(lines.Skip(1));
    }
}
