using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Data;

// The kit's arrangers and readers, through the database. Each test uses its own person.
[TestFixture]
public class VoiceKitTests : VoiceFixture
{
    private static readonly string Sha = new('b', 64);

    private static readonly float[] Print = [0.6f, 0.8f, 0f];

    [Test]
    public async Task SetSwitchAsync_ThenReadSwitchAsync_ShouldRoundTrip()
    {
        await Voice.SetSwitchAsync(on: true, months: 6, policyUrl: "https://example.test/policy");

        (await Voice.ReadSwitchAsync()).ShouldBe(new(true, 6, "https://example.test/policy"));
    }

    [Test]
    public async Task SeedProfileAsync_ThenReadVoiceAsync_ShouldRoundTripWithLastSeen()
    {
        var email = await TestUsers.ApprovedAsync("voice-roundtrip@example.test");
        var at = new DateTimeOffset(2026, 12, 1, 9, 0, 0, TimeSpan.Zero);
        var seen = new DateTimeOffset(2026, 12, 2, 9, 0, 0, TimeSpan.Zero);
        await Voice.SeedProfileAsync(email, Print, Sha, createdAt: at);
        await Voice.SetLastSeenAsync(email, seen);
        var consentId = (await Voice.ReadVoiceAsync(email)).Profile!.ConsentId;
        await Voice.SeedChunkAsync(email, consentId, 2, [1f, 0f, 0f], 8000, at);
        var session = await Voice.SeedDeviceSessionAsync(email);
        await Voice.SeedPhoneCopyAsync(session, "v1", at);

        var read = await Voice.ReadVoiceAsync(email);

        read.Profile!.Print.ShouldBe(Print);
        (read.Profile.ModelSha, read.Profile.Dim, read.Profile.CreatedAt).ShouldBe((Sha, 3, at));
        read.LastSeenAt.ShouldBe(seen);
        var chunk = read.Chunks.Single();
        (chunk.ConsentId, chunk.Step, chunk.SpeechMs, chunk.CreatedAt).ShouldBe((consentId, 2, 8000, at));
        chunk.Print.ShouldBe([1f, 0f, 0f]);
        read.PhoneCopies.Single().HeldVersion.ShouldBe("v1");
    }

    [Test]
    public async Task SetLastSeenAsync_WithNull_ShouldClearIt()
    {
        var email = await TestUsers.ApprovedAsync("voice-lastseen@example.test");
        await Voice.SetLastSeenAsync(email, Clock.GetUtcNow());

        await Voice.SetLastSeenAsync(email, null);

        (await Voice.ReadVoiceAsync(email)).LastSeenAt.ShouldBeNull();
    }

    [Test]
    public async Task SetVoiceMatchAsync_ThenReadSpeakerMatchesAsync_ShouldRoundTrip()
    {
        var recordingId = await CreateAsync(Client, NewRequest("voice-kit-matches"));
        await SeedSpeakersAsync(recordingId, (1, "Ana", [0]), (2, null, [1]));

        await Voice.SetVoiceMatchAsync(recordingId, 2, VoiceMatch.Suggested, 0.71);

        var matches = await Voice.ReadSpeakerMatchesAsync(recordingId);
        matches.Count.ShouldBe(2);
        matches[0].ShouldBe(new(1, "Ana", VoiceMatch.None, null, null));
        matches[1].ShouldBe(new(2, null, VoiceMatch.Suggested, 0.71, null));
    }

    [Test]
    public async Task ReadVoiceAsync_WithAnEmailInAnotherCase_ShouldFindThePerson()
    {
        await TestUsers.ApprovedAsync("voice-case@example.test");
        await Voice.SeedProfileAsync("voice-case@example.test", Print, Sha);

        var read = await Voice.ReadVoiceAsync("Voice-CASE@Example.Test");

        read.Profile.ShouldNotBeNull();
    }

    [Test]
    public async Task SeedProfileAsync_ShouldStoreOnlyProtectedBytes()
    {
        var email = await TestUsers.ApprovedAsync("voice-protected@example.test");
        await Voice.SeedProfileAsync(email, Print, Sha);
        var raw = new byte[Print.Length * sizeof(float)];
        Buffer.BlockCopy(Print, 0, raw, 0, raw.Length);

        var stored = await StoredPrintAsync(email);

        stored.AsSpan().IndexOf(raw).ShouldBe(-1);
        stored.Length.ShouldBeGreaterThan(raw.Length);
    }

    [Test]
    public async Task MakePrintUnreadableAsync_ShouldMakeTryUnprotectNull()
    {
        var email = await TestUsers.ApprovedAsync("voice-unreadable@example.test");
        await Voice.SeedProfileAsync(email, Print, Sha);

        await Voice.MakePrintUnreadableAsync(email);

        var read = await Voice.ReadVoiceAsync(email);
        read.Profile.ShouldNotBeNull();
        read.Profile.Print.ShouldBeNull();
    }

    [Test]
    public async Task SeedProfileAsync_ShouldWriteTheConsentedEventItPointsTo()
    {
        var email = await TestUsers.ApprovedAsync("voice-consent@example.test");
        await Voice.SetSwitchAsync(on: true, policyUrl: "https://example.test/the-policy");
        var at = new DateTimeOffset(2026, 12, 3, 8, 0, 0, TimeSpan.Zero);

        await Voice.SeedProfileAsync(email, Print, Sha, consentVersion: "2", createdAt: at);

        var read = await Voice.ReadVoiceAsync(email);
        var consent = read.Events.Single(e => e.Id == read.Profile!.ConsentId);
        consent.Kind.ShouldBe(VoiceEventKind.Consented);
        consent.At.ShouldBe(at);
        consent.SignedName.ShouldBe("voice-consent");
        consent.ConsentVersion.ShouldBe("2");
        consent.ConsentHash.ShouldBe(new string('0', 64));
        (consent.Locale, consent.Client).ShouldBe(("en-GB", "web"));
        consent.PolicyUrl.ShouldBe("https://example.test/the-policy");
        read.Profile!.ConsentVersion.ShouldBe("2");
    }

    [Test]
    public async Task SeedProfileAsync_WithAPolicyUrl_ShouldUseIt()
    {
        var email = await TestUsers.ApprovedAsync("voice-policy@example.test");
        await Voice.SetSwitchAsync(on: true, policyUrl: "https://example.test/current");

        await Voice.SeedProfileAsync(email, Print, Sha, policyUrl: "https://example.test/older");

        var read = await Voice.ReadVoiceAsync(email);
        read.Events.Single().PolicyUrl.ShouldBe("https://example.test/older");
    }

    [Test]
    public async Task SeedEventAsync_ShouldWriteTheKindAtTheTime()
    {
        var email = await TestUsers.ApprovedAsync("voice-event@example.test");
        var at = new DateTimeOffset(2026, 12, 4, 10, 0, 0, TimeSpan.Zero);

        var id = await Voice.SeedEventAsync(email, VoiceEventKind.DeletedBySwitchOff, at);

        var voiceEvent = (await Voice.ReadVoiceAsync(email)).Events.Single();
        (voiceEvent.Id, voiceEvent.Kind, voiceEvent.At, voiceEvent.Client).ShouldBe((id, VoiceEventKind.DeletedBySwitchOff, at, "web"));
    }

    private async Task<byte[]> StoredPrintAsync(string email)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ScribeWorks.WebApi.Data.AppDbContext>();
        var userId = (await db.Users.AsNoTracking().SingleAsync(u => u.Email.ToLower() == email)).Id;
        return (await db.VoiceProfiles.AsNoTracking().SingleAsync(p => p.UserId == userId)).Print;
    }
}
