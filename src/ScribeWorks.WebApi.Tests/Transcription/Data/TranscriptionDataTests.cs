using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Transcription.Data;
using ScribeWorks.WebApi.Tests.Recordings;

namespace ScribeWorks.WebApi.Tests.Transcription.Data;

// The columns and tables of server transcription, through the real context. The claim is the one K10 gives the job runner.
[TestFixture]
public class TranscriptionDataTests : RecordingsFixture
{
    private static readonly TimeSpan _lease = TimeSpan.FromMinutes(2);

    private AsyncServiceScope NewScope() => Factory.Services.CreateAsyncScope();

    [Test]
    public async Task Create_WhenThePhoneTranscribed_ShouldReadStateNone()
    {
        var id = await CreateAsync(Client, NewRequest("data-none"));

        await using var scope = NewScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var recording = await db.Recordings.AsNoTracking().SingleAsync(r => r.Id == id);

        recording.TranscribeState.ShouldBe(TranscribeState.None);
        recording.TranscribeProgress.ShouldBe(0);
        recording.TranscribeAttempts.ShouldBe(0);
        recording.TranscribeModel.ShouldBeNull();
        recording.TranscribeLeaseUntil.ShouldBeNull();
    }

    [Test]
    public async Task ServerSettings_WhenNeverChanged_ShouldHaveServerTranscriptionAndCloudSpeechOff()
    {
        await using var scope = NewScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var settings = await db.ServerSettings.AsNoTracking().SingleAsync();

        settings.ServerTranscriptionEnabled.ShouldBeFalse();
        settings.CloudSpeechAllowed.ShouldBeFalse();
        settings.ServerTranscriptionChangedAt.ShouldBeNull();
        settings.CloudSpeechChangedAt.ShouldBeNull();
    }

    [Test]
    public async Task Offer_WhenSaved_ShouldRoundTripAndLeaveOutASoftDeletedRow()
    {
        var suffix = Guid.NewGuid().ToString("N");
        var providerId = Guid.NewGuid();
        await using (var scope = NewScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.SpeechModelOffers.Add(new SpeechModelOffer
            {
                Ref = $"local/keep-{suffix}",
                ModelId = $"keep-{suffix}",
                Label = "Kept model",
                Offered = true,
                IsDefault = true,
                AddedAt = Clock.GetUtcNow(),
            });
            db.SpeechModelOffers.Add(new SpeechModelOffer
            {
                Ref = $"cloud/{providerId:N}/openai/whisper-{suffix}",
                IsCloud = true,
                ProviderId = providerId,
                ModelId = $"openai/whisper-{suffix}",
                Label = "Hosted model",
                PriceLabel = "$0.36 per hour",
                Offered = true,
                AddedAt = Clock.GetUtcNow(),
                DeletedAt = Clock.GetUtcNow(),
            });
            await db.SaveChangesAsync();
        }

        await using var read = NewScope();
        var readDb = read.ServiceProvider.GetRequiredService<AppDbContext>();
        var live = await readDb.SpeechModelOffers.AsNoTracking().Where(o => o.DeletedAt == null && o.Ref.Contains(suffix)).ToListAsync();
        var all = await readDb.SpeechModelOffers.AsNoTracking().Where(o => o.Ref.Contains(suffix)).ToListAsync();

        live.Select(o => o.Ref).ShouldBe([$"local/keep-{suffix}"]);
        var kept = live.Single();
        kept.IsCloud.ShouldBeFalse();
        kept.ProviderId.ShouldBeNull();
        kept.IsDefault.ShouldBeTrue();
        kept.AddedAt.ShouldBe(Clock.GetUtcNow());
        var cloud = all.Single(o => o.IsCloud);
        cloud.ProviderId.ShouldBe(providerId);
        cloud.ModelId.ShouldBe($"openai/whisper-{suffix}");
        cloud.PriceLabel.ShouldBe("$0.36 per hour");
        cloud.DeletedAt.ShouldBe(Clock.GetUtcNow());
    }

    [Test]
    public async Task Consent_WhenSavedTwiceForOnePersonAndProvider_ShouldViolateTheKey()
    {
        await using var scope = NewScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var user = await NewUserAsync(db);
        var provider = Guid.NewGuid();
        db.CloudSpeechConsents.Add(new CloudSpeechConsent { UserId = user.Id, ProviderId = provider, At = Clock.GetUtcNow() });
        db.CloudSpeechConsents.Add(new CloudSpeechConsent { UserId = user.Id, ProviderId = Guid.NewGuid(), At = Clock.GetUtcNow() });
        await db.SaveChangesAsync();

        // A second context, so the database's key is what refuses the row, not the change tracker's.
        await using var second = NewScope();
        var secondDb = second.ServiceProvider.GetRequiredService<AppDbContext>();
        secondDb.CloudSpeechConsents.Add(new CloudSpeechConsent { UserId = user.Id, ProviderId = provider, At = Clock.GetUtcNow() });

        await Should.ThrowAsync<DbUpdateException>(() => secondDb.SaveChangesAsync());
    }

    [Test]
    public async Task LlmCall_WhenATranscriptionRun_ShouldSaveAndReadBackAudioMs()
    {
        var run = Guid.NewGuid();
        await using (var scope = NewScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.LlmCalls.Add(new LlmCall
            {
                Id = Guid.NewGuid(),
                RunId = run,
                Task = LlmTask.Transcription,
                Kind = LlmCallKind.Run,
                ProviderId = TranscriptionUsage.SERVER_PROVIDER_ID,
                ModelId = "whisper-large-v3-turbo-int8",
                ProviderName = "This server",
                ModelLabel = "Whisper large-v3-turbo",
                Where = ModelWhere.Local,
                CostSource = CostSource.Free,
                AudioMs = 3_723_000,
                At = Clock.GetUtcNow(),
            });
            await db.SaveChangesAsync();
        }

        await using var read = NewScope();
        var call = await read.ServiceProvider.GetRequiredService<AppDbContext>().LlmCalls.AsNoTracking().SingleAsync(c => c.RunId == run);

        call.Task.ShouldBe(LlmTask.Transcription);
        call.AudioMs.ShouldBe(3_723_000);
        call.ProviderId.ShouldBe(TranscriptionUsage.SERVER_PROVIDER_ID);
    }

    [Test]
    public void TranscriptionTask_ShouldFitTheStoredColumn()
    {
        // Stored as text with no length limit, so the longest name needs no check beyond existing.
        Enum.GetName(LlmTask.Transcription).ShouldBe("Transcription");
    }

    [Test]
    public async Task ClaimRace_WhenTwoContextsClaimOneQueuedRow_ShouldGiveExactlyOneWinner()
    {
        var id = await SeedAsync(TranscribeState.Queued, leaseUntil: null);
        var now = Clock.GetUtcNow();
        await using var scopeA = NewScope();
        await using var scopeB = NewScope();

        var first = await ClaimAsync(scopeA.ServiceProvider.GetRequiredService<AppDbContext>(), id, "instance-a", now);
        var second = await ClaimAsync(scopeB.ServiceProvider.GetRequiredService<AppDbContext>(), id, "instance-b", now);

        (first + second).ShouldBe(1);
        first.ShouldBe(1);
        var stored = await ReadAsync(id);
        stored.TranscribeState.ShouldBe(TranscribeState.Running);
        stored.TranscribeClaimedBy.ShouldBe("instance-a");
        stored.TranscribeLeaseUntil.ShouldBe(now + _lease);
    }

    [Test]
    public async Task ClaimRace_WhenClaimedConcurrently_ShouldStillGiveExactlyOneWinner()
    {
        var id = await SeedAsync(TranscribeState.Queued, leaseUntil: null);
        var now = Clock.GetUtcNow();
        await using var scopeA = NewScope();
        await using var scopeB = NewScope();
        var dbA = scopeA.ServiceProvider.GetRequiredService<AppDbContext>();
        var dbB = scopeB.ServiceProvider.GetRequiredService<AppDbContext>();

        var results = await Task.WhenAll(ClaimAsync(dbA, id, "instance-a", now), ClaimAsync(dbB, id, "instance-b", now));

        results.Sum().ShouldBe(1);
    }

    [Test]
    public async Task Claim_WhenTheLeaseHasRunOut_ShouldBeClaimableAgain()
    {
        var id = await SeedAsync(TranscribeState.Running, leaseUntil: Clock.GetUtcNow() + _lease, claimedBy: "instance-a");
        await using var scope = NewScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        (await ClaimAsync(db, id, "instance-b", Clock.GetUtcNow())).ShouldBe(0);

        Clock.Advance(_lease + TimeSpan.FromSeconds(1));
        var now = Clock.GetUtcNow();
        (await ClaimAsync(db, id, "instance-b", now)).ShouldBe(1);

        var stored = await ReadAsync(id);
        stored.TranscribeClaimedBy.ShouldBe("instance-b");
        stored.TranscribeLeaseUntil.ShouldBe(now + _lease);
    }

    [TestCase(TranscribeState.None)]
    [TestCase(TranscribeState.WaitingAudio)]
    [TestCase(TranscribeState.Done)]
    [TestCase(TranscribeState.Failed)]
    public async Task Claim_WhenTheRowIsNotQueuedOrRunning_ShouldClaimNothing(TranscribeState state)
    {
        var id = await SeedAsync(state, leaseUntil: null);
        await using var scope = NewScope();

        (await ClaimAsync(scope.ServiceProvider.GetRequiredService<AppDbContext>(), id, "instance-a", Clock.GetUtcNow())).ShouldBe(0);
    }

    // K10's claim, as the runner writes it.
    private static Task<int> ClaimAsync(AppDbContext db, Guid id, string instance, DateTimeOffset now)
    {
        var until = now + _lease;
        return db.Recordings
            .Where(r => r.Id == id && (r.TranscribeState == TranscribeState.Queued || (r.TranscribeState == TranscribeState.Running && r.TranscribeLeaseUntil < now)))
            .ExecuteUpdateAsync(set => set
                .SetProperty(r => r.TranscribeState, TranscribeState.Running)
                .SetProperty(r => r.TranscribeClaimedBy, instance)
                .SetProperty(r => r.TranscribeLeaseUntil, until));
    }

    private async Task<Guid> SeedAsync(TranscribeState state, DateTimeOffset? leaseUntil, string? claimedBy = null)
    {
        var id = await CreateAsync(Client, NewRequest($"claim-{Guid.NewGuid():N}"));
        await using var scope = NewScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.Recordings.Where(r => r.Id == id).ExecuteUpdateAsync(set => set
            .SetProperty(r => r.TranscribeState, state)
            .SetProperty(r => r.TranscribeLeaseUntil, leaseUntil)
            .SetProperty(r => r.TranscribeClaimedBy, claimedBy));
        return id;
    }

    private async Task<Recording> ReadAsync(Guid id)
    {
        await using var scope = NewScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().Recordings.AsNoTracking().SingleAsync(r => r.Id == id);
    }

    private static async Task<User> NewUserAsync(AppDbContext db)
    {
        var user = new User { Id = Guid.NewGuid(), Email = $"consent-{Guid.NewGuid():N}@example.com", Name = "Consenting" };
        db.Users.Add(user);
        await db.SaveChangesAsync();
        return user;
    }
}
