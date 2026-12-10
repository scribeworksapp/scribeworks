using System.Buffers.Binary;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.VoiceProfiles.Matching;
using ScribeWorks.WebApi.Features.VoiceProfiles.Phone;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Phone;

// What the owner's own phone downloads (V2): the states, the print on the wire, and the copy every call records.
[TestFixture]
public class PhoneProfileTests : VoiceApiFixture
{
    private const string PHONE = "/api/voice-profile/phone";

    private static readonly string[] FieldNames = ["state", "version", "modelSha", "dim", "print", "matchAt", "marginAt"];

    private static string NoneJson => Golden.Load("voice-profiles/phone-voice-profile-none.json").ToJsonString();

    [SetUp]
    public void ResetFakes() => Embedder.ModelSha = SpeakerModels.EMBEDDING_SHA;

    [Test]
    public async Task Phone_WhenReady_ShouldRoundTripTheSeededPrint()
    {
        var print = FakeVoiceEmbedder.PrintOf(5);
        await Voice.SetSwitchAsync(on: true);
        using var phone = await NewPhoneAsync("phone-roundtrip@example.test");
        await Voice.SeedProfileAsync("phone-roundtrip@example.test", print, SpeakerModels.EMBEDDING_SHA);

        var body = await GetAsync(phone);

        var bytes = Convert.FromBase64String(body["print"]!.GetValue<string>());
        var floats = Enumerable.Range(0, bytes.Length / sizeof(float))
            .Select(i => BinaryPrimitives.ReadSingleLittleEndian(bytes.AsSpan(i * sizeof(float))))
            .ToList();
        floats.ShouldBe(print);
    }

    [Test]
    public async Task Phone_WhenReady_ShouldMatchPhoneVoiceProfileReadyGolden()
    {
        var golden = Golden.Load("voice-profiles/phone-voice-profile-ready.json");
        await Voice.SetSwitchAsync(on: true);
        using var phone = await NewPhoneAsync("phone-golden-ready@example.test");
        await Voice.SeedProfileAsync("phone-golden-ready@example.test", FakeVoiceEmbedder.PrintOf(7), golden["modelSha"]!.GetValue<string>());
        Embedder.ModelSha = golden["modelSha"]!.GetValue<string>();

        var body = await GetAsync(phone);

        body.AsObject().Select(p => p.Key).ShouldBe(FieldNames);
        body["state"]!.GetValue<string>().ShouldBe(golden["state"]!.GetValue<string>());
        body["modelSha"]!.GetValue<string>().ShouldBe(golden["modelSha"]!.GetValue<string>());
        body["dim"]!.GetValue<int>().ShouldBe(golden["dim"]!.GetValue<int>());
        body["matchAt"]!.GetValue<double>().ShouldBe(golden["matchAt"]!.GetValue<double>());
        body["marginAt"]!.GetValue<double>().ShouldBe(golden["marginAt"]!.GetValue<double>());
        body["version"]!.GetValue<string>().Length.ShouldBe(golden["version"]!.GetValue<string>().Length);
        body["print"]!.GetValue<string>().ShouldNotBeNullOrEmpty();
    }

    [Test]
    public async Task Phone_Thresholds_ShouldBeTheMatchRules()
    {
        await Voice.SetSwitchAsync(on: true);
        using var phone = await NewPhoneAsync("phone-thresholds@example.test");
        await Voice.SeedProfileAsync("phone-thresholds@example.test", FakeVoiceEmbedder.PrintOf(3), SpeakerModels.EMBEDDING_SHA);

        var body = await GetAsync(phone);

        body["matchAt"]!.GetValue<double>().ShouldBe(MatchRules.MatchAt);
        body["marginAt"]!.GetValue<double>().ShouldBe(MatchRules.Margin);
    }

    [Test]
    public async Task Phone_WhenSwitchOff_ShouldMatchTheOffGolden()
    {
        await Voice.SetSwitchAsync(on: false);
        using var phone = await NewPhoneAsync("phone-off@example.test");

        var body = await GetAsync(phone);

        body.ToJsonString().ShouldBe(Golden.Load("voice-profiles/phone-voice-profile-off.json").ToJsonString());
    }

    [Test]
    public async Task Phone_WhenNoProfile_ShouldMatchTheNoneGolden()
    {
        await Voice.SetSwitchAsync(on: true);
        using var phone = await NewPhoneAsync("phone-none@example.test");

        var body = await GetAsync(phone);

        body.ToJsonString().ShouldBe(NoneJson);
    }

    [Test]
    public async Task Phone_WhenPrintUnreadable_ShouldBeNone()
    {
        await Voice.SetSwitchAsync(on: true);
        using var phone = await NewPhoneAsync("phone-unreadable@example.test");
        await Voice.SeedProfileAsync("phone-unreadable@example.test", FakeVoiceEmbedder.PrintOf(5), SpeakerModels.EMBEDDING_SHA);
        await Voice.MakePrintUnreadableAsync("phone-unreadable@example.test");

        var body = await GetAsync(phone);

        body.ToJsonString().ShouldBe(NoneJson);
    }

    [Test]
    public async Task Phone_WhenOtherModel_ShouldBeNone()
    {
        await Voice.SetSwitchAsync(on: true);
        using var phone = await NewPhoneAsync("phone-model@example.test");
        await Voice.SeedProfileAsync("phone-model@example.test", FakeVoiceEmbedder.PrintOf(5), SpeakerModels.EMBEDDING_SHA);
        Embedder.ModelSha = new string('a', 64);

        var body = await GetAsync(phone);

        body.ToJsonString().ShouldBe(NoneJson);
    }

    [Test]
    public async Task Phone_WhenOldConsentVersion_ShouldBeNone()
    {
        await Voice.SetSwitchAsync(on: true);
        using var phone = await NewPhoneAsync("phone-old-consent@example.test");
        await Voice.SeedProfileAsync("phone-old-consent@example.test", FakeVoiceEmbedder.PrintOf(5), SpeakerModels.EMBEDDING_SHA, consentVersion: "0");

        var body = await GetAsync(phone);

        body.ToJsonString().ShouldBe(NoneJson);
    }

    [Test]
    public async Task Phone_WhenPolicyUrlChanged_ShouldBeNone()
    {
        await Voice.SetSwitchAsync(on: true);
        using var phone = await NewPhoneAsync("phone-policy@example.test");
        await Voice.SeedProfileAsync("phone-policy@example.test", FakeVoiceEmbedder.PrintOf(5), SpeakerModels.EMBEDDING_SHA);
        await Voice.SetSwitchAsync(on: true, policyUrl: "https://example.com/a-new-policy");

        var body = await GetAsync(phone);

        body.ToJsonString().ShouldBe(NoneJson);
    }

    [Test]
    public async Task Phone_ShouldRecordHaveAndSyncedAtPerSession()
    {
        await Voice.SetSwitchAsync(on: true);
        using var first = await NewPhoneAsync("phone-copies@example.test", "First phone");
        using var second = await NewPhoneAsync("phone-copies@example.test", "Second phone");

        (await first.GetAsync($"{PHONE}?have=abc")).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await second.GetAsync(PHONE)).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await first.GetAsync($"{PHONE}?have=def")).StatusCode.ShouldBe(HttpStatusCode.OK);

        var copies = (await Voice.ReadVoiceAsync("phone-copies@example.test")).PhoneCopies;
        copies.Count.ShouldBe(2);
        copies.Select(c => c.HeldVersion).OrderBy(v => v).ShouldBe([null, "def"]);
        copies.ShouldAllBe(c => c.SyncedAt > DateTimeOffset.UnixEpoch);
    }

    [Test]
    public async Task Phone_WhenHaveTooLong_ShouldBe400InvalidRequest()
    {
        await Voice.SetSwitchAsync(on: true);
        using var phone = await NewPhoneAsync("phone-have-long@example.test");

        var response = await phone.GetAsync($"{PHONE}?have={new string('a', PhoneVoiceProfiles.HAVE_MAX + 1)}");

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadFromJsonAsync<JsonNode>())!["error"]!.GetValue<string>().ShouldBe("invalid_request");
        (await Voice.ReadVoiceAsync("phone-have-long@example.test")).PhoneCopies.ShouldBeEmpty();
    }

    [Test]
    public async Task Phone_ShouldNeverReturnAnotherPersonsProfile()
    {
        await Voice.SetSwitchAsync(on: true);
        using var owner = await NewPhoneAsync("phone-owner@example.test");
        using var other = await NewPhoneAsync("phone-other@example.test");
        await Voice.SeedProfileAsync("phone-owner@example.test", FakeVoiceEmbedder.PrintOf(5), SpeakerModels.EMBEDDING_SHA);

        var ownerBody = await GetAsync(owner);
        var otherBody = await GetAsync(other);

        ownerBody["state"]!.GetValue<string>().ShouldBe("ready");
        otherBody.ToJsonString().ShouldBe(NoneJson);
    }

    [Test]
    public async Task Phone_WhenSessionEnded_ShouldBe401()
    {
        await Voice.SetSwitchAsync(on: true);
        using var phone = await NewPhoneAsync("phone-ended@example.test");
        (await phone.DeleteAsync("/api/auth/device-sessions/current")).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        var response = await phone.GetAsync(PHONE);

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task Phone_Version_ShouldBeTheProfileId()
    {
        await Voice.SetSwitchAsync(on: true);
        using var phone = await NewPhoneAsync("phone-version@example.test");
        await Voice.SeedProfileAsync("phone-version@example.test", FakeVoiceEmbedder.PrintOf(5), SpeakerModels.EMBEDDING_SHA);

        var body = await GetAsync(phone);

        var stored = (await Voice.ReadVoiceAsync("phone-version@example.test")).Profile!;
        body["version"]!.GetValue<string>().ShouldBe(stored.Id.ToString("N"));
    }

    // The exchange limiter allows ten sign-ins a minute per app, and this fixture signs in more phones than that, so each new
    // phone starts a new window.
    private async Task<HttpClient> NewPhoneAsync(string email, string deviceName = "Pixel 9")
    {
        Clock.Advance(TimeSpan.FromMinutes(1));
        return await PhoneClientAsync(email, deviceName);
    }

    private static async Task<JsonNode> GetAsync(HttpClient phone)
    {
        var response = await phone.GetAsync(PHONE);
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        return (await response.Content.ReadFromJsonAsync<JsonNode>())!;
    }
}
