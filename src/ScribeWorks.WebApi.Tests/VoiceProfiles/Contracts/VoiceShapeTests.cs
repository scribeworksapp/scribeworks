using System.Text.Json;
using ScribeWorks.WebApi.Features.VoiceProfiles;
using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;
using ScribeWorks.WebApi.Features.VoiceProfiles.Page;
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

    [Test]
    public void ConsentRecordGolden_ShouldHaveOneEventPerLine()
    {
        var lines = Golden.LoadText("voice-profiles/consent-record.txt").Split('\n', StringSplitOptions.RemoveEmptyEntries);

        lines[0].ShouldBe(ConsentRecordLine.Header);
        lines.Length.ShouldBe(3);
        lines.Skip(1).Select(ConsentRecordLine.Parse).ShouldAllBe(row => row.SignedName == "Lena Fischer");
    }
}
