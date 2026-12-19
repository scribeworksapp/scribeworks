using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Features.DeviceSessions.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Shared;
using ScribeWorks.WebApi.Infrastructure.Identity;
using ScribeWorks.WebApi.Tests.Support;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Kit;

// The test kit for voice profiles: arrange and read voice state straight in the database. With SCR-5's SpeakersFixture it is the
// only database access tests may use; everything else goes through the API. It is composed, not inherited, because the speaker
// fixtures form a chain, and it makes its own scope for every call. Email lookups lower-case both sides, because Postgres
// compares text case-sensitively.
public sealed class VoiceKit(IServiceProvider services)
{
    public const string DEFAULT_POLICY_URL = "https://example.com/voice-policy";

    // On the Postgres tier the app has no voice key folder of its own, so give it one beside the test database.
    public static IReadOnlyDictionary<string, string?> KeysConfig(string dbPath)
        => TestPostgresDatabases.IsEnabled
            ? new Dictionary<string, string?> { [VoicePrints.KEYS_DIR_SETTING] = Path.Combine(DataProtectionSetup.KeysFolderOf(dbPath), "voice-keys") }
            : new Dictionary<string, string?>();

    public Task SetSwitchAsync(bool on, int months = 12, string? policyUrl = DEFAULT_POLICY_URL)
        => ChangeAsync(async (db, _) =>
        {
            var settings = await db.ServerSettings.SingleAsync(s => s.Id == ServerSettings.ROW_ID);
            settings.VoiceProfilesEnabled = on;
            settings.VoiceUnusedMonths = months;
            settings.VoicePolicyUrl = policyUrl;
        });

    // The shared-matching switch and the places list (newline-joined); no places means the default list.
    public Task SetSharedAsync(bool on, params string[] places)
        => ChangeAsync(async (db, _) =>
        {
            var settings = await db.ServerSettings.SingleAsync(s => s.Id == ServerSettings.ROW_ID);
            settings.SharedMatchingEnabled = on;
            settings.SharedMatchingPlaces = places.Length == 0 ? null : SharedPlaces.Join(places);
        });

    // A ready profile whose person signed for shared matching (by default under the current text and the server's policy address). Returns the
    // SharedConsented event's Id.
    public async Task<Guid> SeedSharedProfileAsync(string email, float[] print, string modelSha, string? sharedVersion = null, string? policyUrl = null)
    {
        await SeedProfileAsync(email, print, modelSha);
        var consentId = Guid.NewGuid();
        await ChangeAsync(async (db, scope) =>
        {
            var user = await UserAsync(db, email);
            var settings = await db.ServerSettings.AsNoTracking().SingleAsync(s => s.Id == ServerSettings.ROW_ID);
            db.VoiceEvents.Add(new VoiceEvent
            {
                Id = consentId,
                UserId = user.Id,
                Kind = VoiceEventKind.SharedConsented,
                At = scope.GetRequiredService<TimeProvider>().GetUtcNow(),
                Client = "web",
                SignedName = user.Name,
                Locale = "en-GB",
                PolicyUrl = policyUrl ?? settings.VoicePolicyUrl,
                SharedVersion = sharedVersion ?? SharedConsentVersion.Current,
                SharedHash = new string('0', 64),
                Places = SharedPlaces.Join(SharedPlaces.Parse(settings.SharedMatchingPlaces)),
            });
            (await db.VoiceProfiles.SingleAsync(p => p.UserId == user.Id)).SharedConsentId = consentId;
        });
        return consentId;
    }

    public Task SeedDeclineAsync(Guid recordingId, string email)
        => ChangeAsync(async (db, scope) =>
        {
            var user = await UserAsync(db, email);
            db.VoiceDeclines.Add(new VoiceDecline { Id = Guid.NewGuid(), RecordingId = recordingId, UserId = user.Id, At = scope.GetRequiredService<TimeProvider>().GetUtcNow() });
        });

    // Marks a speaker as matched with this colleague, as a colleague's match is stored.
    public Task SetColleagueMatchAsync(Guid recordingId, int speakerNumber, string email, double score = 0.8)
        => ChangeAsync(async (db, _) =>
        {
            var user = await UserAsync(db, email);
            var speaker = await db.Speakers.SingleAsync(s => s.RecordingId == recordingId && s.Number == speakerNumber);
            speaker.VoiceMatch = VoiceMatch.Matched;
            speaker.VoiceScore = score;
            speaker.Name = user.Name;
            speaker.VoiceUserId = user.Id;
        });

    public async Task<Guid> ReadUserIdAsync(string email)
    {
        using var scope = services.CreateScope();
        return (await UserAsync(scope.ServiceProvider.GetRequiredService<AppDbContext>(), email, track: false)).Id;
    }

    public async Task<Guid?> ReadVoiceUserIdAsync(Guid recordingId, int speakerNumber)
    {
        using var scope = services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.Speakers.AsNoTracking().Where(s => s.RecordingId == recordingId && s.Number == speakerNumber).Select(s => s.VoiceUserId).SingleAsync();
    }

    public async Task<Guid?> ReadSharedConsentIdAsync(string email)
    {
        using var scope = services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var user = await UserAsync(db, email, track: false);
        return await db.VoiceProfiles.AsNoTracking().Where(p => p.UserId == user.Id).Select(p => p.SharedConsentId).SingleOrDefaultAsync();
    }

    // Makes the person's profile and the Consented event it points to (so it is ready under the profile rules). Returns the profile's Id.
    public async Task<Guid> SeedProfileAsync(
        string email,
        float[] print,
        string modelSha,
        string consentVersion = "1",
        DateTimeOffset? createdAt = null,
        string? policyUrl = null)
    {
        var profileId = Guid.NewGuid();
        await ChangeAsync(async (db, scope) =>
        {
            var user = await UserAsync(db, email);
            var at = createdAt ?? scope.GetRequiredService<TimeProvider>().GetUtcNow();
            var settings = await db.ServerSettings.AsNoTracking().SingleAsync(s => s.Id == ServerSettings.ROW_ID);
            var consent = ConsentedEvent(
                user.Id,
                user.Name,
                consentVersion,
                at,
                policyUrl ?? settings.VoicePolicyUrl,
                "en-GB",
                "web",
                null);
            db.VoiceEvents.Add(consent);
            db.VoiceProfiles.Add(new VoiceProfile
            {
                Id = profileId,
                UserId = user.Id,
                ModelSha = modelSha,
                Dim = print.Length,
                Print = scope.GetRequiredService<VoicePrints>().Protect(print),
                SpeechMs = 30_000,
                ConsentId = consent.Id,
                ConsentVersion = consentVersion,
                CreatedAt = at,
            });
        });
        return profileId;
    }

    // Writes any event with Client "web" and returns its Id. A Consented one carries the same fields SeedProfileAsync gives.
    public async Task<Guid> SeedEventAsync(
        string email,
        VoiceEventKind kind,
        DateTimeOffset at,
        string? policyUrl = null,
        string? signedName = null,
        string? locale = null,
        string? client = null,
        string? consentHash = null)
    {
        var id = Guid.NewGuid();
        await ChangeAsync(async (db, scope) =>
        {
            var user = await UserAsync(db, email);
            var settings = await db.ServerSettings.AsNoTracking().SingleAsync(s => s.Id == ServerSettings.ROW_ID);
            var resolvedClient = client ?? "web";
            var url = policyUrl;
            if (url == null && resolvedClient == "web")
            {
                url = settings.VoicePolicyUrl;
            }

            string? resolvedLocale = locale;
            if (resolvedLocale == null && resolvedClient == "web")
            {
                resolvedLocale = "en-GB";
            }

            var voiceEvent = kind == VoiceEventKind.Consented
                ? ConsentedEvent(
                    user.Id,
                    signedName ?? user.Name,
                    "1",
                    at,
                    url,
                    resolvedLocale,
                    resolvedClient,
                    consentHash)
                : new VoiceEvent { UserId = user.Id, Kind = kind, At = at, Client = "web" };
            voiceEvent.Id = id;
            db.VoiceEvents.Add(voiceEvent);
        });
        return id;
    }

    public Task SetLastSeenAsync(string email, DateTimeOffset? at)
        => ChangeAsync(async (db, _) => (await UserAsync(db, email)).LastSeenAt = at);

    public Task SeedChunkAsync(string email, Guid consentId, int step, float[] print, int speechMs, DateTimeOffset? createdAt = null)
        => ChangeAsync(async (db, scope) =>
        {
            var user = await UserAsync(db, email);
            db.VoiceEnrolmentChunks.Add(new VoiceEnrolmentChunk
            {
                Id = Guid.NewGuid(),
                UserId = user.Id,
                ConsentId = consentId,
                Step = step,
                Print = scope.GetRequiredService<VoicePrints>().Protect(print),
                SpeechMs = speechMs,
                CreatedAt = createdAt ?? scope.GetRequiredService<TimeProvider>().GetUtcNow(),
            });
        });

    public Task SeedPhoneCopyAsync(Guid deviceSessionId, string? heldVersion, DateTimeOffset syncedAt)
        => ChangeAsync((db, _) =>
        {
            db.PhoneVoiceCopies.Add(new PhoneVoiceCopy { DeviceSessionId = deviceSessionId, HeldVersion = heldVersion, SyncedAt = syncedAt });
            return Task.CompletedTask;
        });

    // A signed-in phone for this person, so phone copies have a session to belong to. Returns the session's Id.
    public async Task<Guid> SeedDeviceSessionAsync(string email, string deviceName = "Test phone")
    {
        var id = Guid.NewGuid();
        await ChangeAsync(async (db, scope) =>
        {
            var user = await UserAsync(db, email);
            var now = scope.GetRequiredService<TimeProvider>().GetUtcNow();
            db.DeviceSessions.Add(new DeviceSession
            {
                Id = id,
                UserId = user.Id,
                DeviceName = deviceName,
                SecretHash = Guid.NewGuid().ToString("N"),
                CreatedAt = now,
                LastUsedAt = now,
                ExpiresAt = now.AddDays(30),
            });
        });
        return id;
    }

    public Task SetVoiceMatchAsync(Guid recordingId, int speakerNumber, VoiceMatch match, double? score = null)
        => ChangeAsync(async (db, _) =>
        {
            var speaker = await db.Speakers.SingleAsync(s => s.RecordingId == recordingId && s.Number == speakerNumber);
            speaker.VoiceMatch = match;
            speaker.VoiceScore = score;
        });

    // Overwrites the stored print with bytes a fresh key ring wrote, which no key in the app's ring can read.
    public Task MakePrintUnreadableAsync(string email)
        => ChangeAsync(async (db, _) =>
        {
            var user = await UserAsync(db, email);
            var profile = await db.VoiceProfiles.SingleAsync(p => p.UserId == user.Id);
            var folder = Directory.CreateTempSubdirectory("scribe-works-other-ring-").FullName;
            try
            {
                var otherRing = new VoicePrints(
                    new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { [VoicePrints.KEYS_DIR_SETTING] = folder }).Build(),
                    NullLogger<VoicePrints>.Instance);
                profile.Print = otherRing.Protect(new float[Math.Max(profile.Dim, 1)]);
            }
            finally
            {
                Directory.Delete(folder, recursive: true);
            }
        });

    public async Task<VoiceRead> ReadVoiceAsync(string email)
    {
        using var scope = services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var prints = scope.ServiceProvider.GetRequiredService<VoicePrints>();
        var user = await UserAsync(db, email, track: false);
        var profile = await db.VoiceProfiles.AsNoTracking().SingleOrDefaultAsync(p => p.UserId == user.Id);
        var chunks = await db.VoiceEnrolmentChunks.AsNoTracking().Where(c => c.UserId == user.Id).OrderBy(c => c.Step).ToListAsync();
        var events = (await db.VoiceEvents.AsNoTracking().Where(e => e.UserId == user.Id).ToListAsync()).OrderBy(e => e.At).ToList();
        var sessionIds = await db.DeviceSessions.AsNoTracking().Where(s => s.UserId == user.Id).Select(s => s.Id).ToListAsync();
        var copies = await db.PhoneVoiceCopies.AsNoTracking().Where(c => sessionIds.Contains(c.DeviceSessionId)).ToListAsync();
        return new VoiceRead(
            profile is null
                ? null
                : new VoiceProfileRead(profile.Id, profile.ModelSha, profile.Dim, prints.TryUnprotect(profile.Print), profile.SpeechMs, profile.ConsentId, profile.ConsentVersion, profile.CreatedAt),
            chunks.Select(c => new VoiceChunkRead(c.Id, c.ConsentId, c.Step, prints.TryUnprotect(c.Print), c.SpeechMs, c.CreatedAt)).ToList(),
            events,
            copies,
            user.LastSeenAt);
    }

    public async Task<SwitchRead> ReadSwitchAsync()
    {
        using var scope = services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var settings = await db.ServerSettings.AsNoTracking().SingleAsync(s => s.Id == ServerSettings.ROW_ID);
        return new SwitchRead(settings.VoiceProfilesEnabled, settings.VoiceUnusedMonths, settings.VoicePolicyUrl);
    }

    public async Task<IReadOnlyList<SpeakerMatchRead>> ReadSpeakerMatchesAsync(Guid recordingId)
    {
        using var scope = services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var speakers = await db.Speakers.AsNoTracking()
            .Where(s => s.RecordingId == recordingId && s.MergedIntoId == null && s.RemovedAt == null)
            .OrderBy(s => s.Number)
            .ToListAsync();
        return speakers.Select(s => new SpeakerMatchRead(s.Number, s.Name, s.VoiceMatch, s.VoiceScore, s.VoiceModelSha)).ToList();
    }

    private static VoiceEvent ConsentedEvent(
        Guid userId,
        string name,
        string version,
        DateTimeOffset at,
        string? policyUrl,
        string? locale,
        string client,
        string? consentHash)
        => new()
        {
            Id = Guid.NewGuid(),
            UserId = userId,
            Kind = VoiceEventKind.Consented,
            At = at,
            Client = client,
            SignedName = name,
            Locale = locale,
            ConsentVersion = version,
            ConsentHash = consentHash ?? new string('0', 64),
            PolicyUrl = policyUrl,
        };

    private static async Task<Features.Accounts.User> UserAsync(AppDbContext db, string email, bool track = true)
    {
        var lower = email.ToLowerInvariant();
        var users = track ? db.Users : db.Users.AsNoTracking();
        return await users.SingleAsync(u => u.Email.ToLower() == lower);
    }

    private async Task ChangeAsync(Func<AppDbContext, IServiceProvider, Task> change)
    {
        using var scope = services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await change(db, scope.ServiceProvider);
        await db.SaveChangesAsync();
    }
}
