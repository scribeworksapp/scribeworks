using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Page;
using ScribeWorks.WebApi.Features.VoiceProfiles.Shared;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Enrolment;

// Making a profile: sign the consent, read three passage parts, create it, then try it.
public interface IVoiceEnrolment
{
    Task<ConsentResponse> ConsentAsync(ConsentRequest request);

    // The body is raw audio. The content type is passed as the client sent it (null when it sent none).
    Task<ChunkResult> ChunkAsync(Guid consentId, int step, Stream body, string? contentType, CancellationToken ct);

    Task<VoiceProfilePage> CreateAsync(CreateProfileRequest request);

    Task<TestResult> TestAsync(Stream body, string? contentType, CancellationToken ct);
}

// Every call is for the signed-in person only and starts with the admin switch. Audio is decoded in memory by IEnrolmentAudio and
// never stored; only a part's print is kept, protected by VoicePrints, until the profile is made. A print is never logged.
[RegisterPerRequest(For = typeof(IVoiceEnrolment))]
public sealed class VoiceEnrolment(
    AppDbContext db,
    ICurrentUser currentUser,
    VoiceGuard guard,
    VoicePrints prints,
    IVoiceEmbedder embedder,
    IEnrolmentAnalyser analyser,
    IEnrolmentAudio audio,
    IVoiceProfiles profiles,
    IPublicUrls urls,
    TimeProvider clock) : IVoiceEnrolment
{
    public async Task<ConsentResponse> ConsentAsync(ConsentRequest request)
    {
        await guard.RequireOnAsync();
        if (request.Version != VoiceConsentText.Version)
        {
            throw new BadRequestException(VoiceErrors.CONSENT_OUTDATED);
        }

        var signedName = request.SignedName?.Trim();
        if (!request.Agreed || string.IsNullOrEmpty(signedName))
        {
            throw new BadRequestException(VoiceErrors.CONSENT_INCOMPLETE);
        }

        var locale = string.IsNullOrWhiteSpace(request.Locale) ? null : request.Locale.Trim();
        var client = request.Client?.Trim();
        if (string.IsNullOrEmpty(client)
            || client.Length > VoiceEvent.CLIENT_MAX
            || signedName.Length > VoiceEvent.SIGNED_NAME_MAX
            || locale?.Length > VoiceEvent.LOCALE_MAX)
        {
            throw new BadRequestException(VoiceErrors.INVALID_REQUEST);
        }

        if (request.Shared is { } shared)
        {
            SharedSigning.RequireSigned(shared.Version, shared.Agreed, shared.LivesOutside);
        }

        var userId = currentUser.Id!.Value;
        var settings = await ReadSettingsAsync();
        var serverName = new Uri(urls.Base).Host;
        if (request.Shared != null)
        {
            var hasSigned = await db.VoiceProfiles.AsNoTracking().AnyAsync(p => p.UserId == userId && p.SharedConsentId != null);
            SharedSigning.RequireMaySign(settings, hasSigned);
        }

        var consent = new VoiceEvent
        {
            Id = Guid.CreateVersion7(clock.GetUtcNow()),
            UserId = userId,
            Kind = VoiceEventKind.Consented,
            At = clock.GetUtcNow(),
            Client = client,
            SignedName = signedName,
            Locale = locale,
            ConsentVersion = VoiceConsentText.Version,
            ConsentHash = VoiceConsentText.Hash(serverName, settings.VoiceUnusedMonths),
            PolicyUrl = settings.VoicePolicyUrl,
        };
        if (request.Shared != null)
        {
            SharedSigning.Stamp(consent, settings, serverName);
        }

        await using var transaction = await db.Database.BeginTransactionAsync();
        await db.VoiceEnrolmentChunks.Where(c => c.UserId == userId).ExecuteDeleteAsync();
        db.VoiceEvents.Add(consent);
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
        return new ConsentResponse(consent.Id);
    }

    public async Task<ChunkResult> ChunkAsync(Guid consentId, int step, Stream body, string? contentType, CancellationToken ct)
    {
        await guard.RequireOnAsync();
        if (step is < EnrolmentLimits.FIRST_STEP or > EnrolmentLimits.LAST_STEP)
        {
            throw new BadRequestException(VoiceErrors.INVALID_REQUEST, "step");
        }

        var userId = currentUser.Id!.Value;
        await RequireConsentAsync(userId, consentId);
        EnrolmentLimits.RequireAudioType(contentType);
        var samples = await DecodeAsync(body, contentType!, ct);
        var analysis = await analyser.AnalyseAsync(samples, ct);
        var others = await YoungPartsAsync(userId, consentId, exceptStep: step);
        var reason = analysis.Reason ?? (IsAlike(analysis.Print, others) ? null : ChunkReasons.NOT_ALIKE);
        if (reason is null)
        {
            await ReplacePartAsync(userId, consentId, step, analysis);
        }

        var total = reason is null
            ? others.Sum(o => o.SpeechMs) + analysis.SpeechMs
            : (await YoungPartsAsync(userId, consentId)).Sum(o => o.SpeechMs);
        return new ChunkResult(
            step,
            reason is null,
            reason,
            ChunkReasons.LabelOf(reason),
            analysis.SpeechMs,
            total,
            EnrolmentLimits.NEEDED_MS,
            EnrolmentLimits.MINIMUM_MS,
            total >= EnrolmentLimits.MINIMUM_MS);
    }

    public async Task<VoiceProfilePage> CreateAsync(CreateProfileRequest request)
    {
        await guard.RequireOnAsync();
        var userId = currentUser.Id!.Value;
        var consent = await RequireConsentAsync(userId, request.ConsentId);
        var parts = await YoungPartsAsync(userId, request.ConsentId);
        var speechMs = parts.Sum(p => p.SpeechMs);
        if (speechMs < EnrolmentLimits.MINIMUM_MS)
        {
            throw new BadRequestException(VoiceErrors.NOT_ENOUGH_SPEECH);
        }

        var now = clock.GetUtcNow();
        var print = VoicePrints.MeanNormalised(parts.Select(p => p.Print).ToList());
        await using var transaction = await db.Database.BeginTransactionAsync();
        var earlier = await db.VoiceProfiles.AsNoTracking().Where(p => p.UserId == userId).Select(p => new { p.SharedConsentId }).SingleOrDefaultAsync();
        var remade = earlier != null;
        await db.VoiceProfiles.Where(p => p.UserId == userId).ExecuteDeleteAsync();
        var signedShared = consent.SharedVersion != null && !await EndedSinceAsync(userId, consent);
        await db.VoiceEnrolmentChunks.Where(c => c.UserId == userId).ExecuteDeleteAsync();
        db.VoiceProfiles.Add(new VoiceProfile
        {
            Id = Guid.NewGuid(),
            UserId = userId,
            ModelSha = embedder.ModelSha,
            Dim = embedder.Dim,
            Print = prints.Protect(print),
            SpeechMs = speechMs,
            ConsentId = consent.Id,
            ConsentVersion = VoiceConsentText.Version,
            SharedConsentId = signedShared ? consent.Id : null,
            CreatedAt = now,
        });
        if (earlier?.SharedConsentId != null && !signedShared)
        {
            db.VoiceEvents.Add(new VoiceEvent { Id = Guid.NewGuid(), UserId = userId, Kind = VoiceEventKind.SharedStopped, At = now, Client = consent.Client });
        }

        db.VoiceEvents.Add(new VoiceEvent
        {
            Id = Guid.NewGuid(),
            UserId = userId,
            Kind = remade ? VoiceEventKind.Remade : VoiceEventKind.Created,
            At = now,
            Client = consent.Client,
            ConsentVersion = VoiceConsentText.Version,
        });
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
        return await profiles.GetAsync();
    }

    public async Task<TestResult> TestAsync(Stream body, string? contentType, CancellationToken ct)
    {
        await guard.RequireOnAsync();
        var userId = currentUser.Id!.Value;
        var stored = await UsableProfilePrintAsync(userId) ?? throw new ConflictException(VoiceErrors.NO_PROFILE);
        EnrolmentLimits.RequireAudioType(contentType);
        var samples = await DecodeAsync(body, contentType!, ct);
        var print = await embedder.EmbedAsync(samples, ct);
        return TestBands.Of(VoicePrints.Cosine(print, stored));
    }

    // True when the person has stopped, deleted or lost their profile since they signed this consent, so its shared signature is spent
    // and only a new signature brings shared matching back.
    private async Task<bool> EndedSinceAsync(Guid userId, VoiceEvent consent)
    {
        var endings = new[] { VoiceEventKind.SharedStopped, VoiceEventKind.Deleted, VoiceEventKind.DeletedBySwitchOff, VoiceEventKind.Expired, VoiceEventKind.RemovedWithAccount };
        var later = await db.VoiceEvents.AsNoTracking().Where(e => e.UserId == userId && endings.Contains(e.Kind)).Select(e => e.At).ToListAsync();
        return later.Any(at => at > consent.At);
    }

    private Task<ServerSettings> ReadSettingsAsync()
        => db.ServerSettings.AsNoTracking().SingleAsync(s => s.Id == ServerSettings.ROW_ID);

    // The caller's latest Consented event, which must be this one and of the current version.
    private async Task<VoiceEvent> RequireConsentAsync(Guid userId, Guid consentId)
    {
        var consents = await db.VoiceEvents.AsNoTracking().Where(e => e.UserId == userId && e.Kind == VoiceEventKind.Consented).ToListAsync();
        var latest = consents.OrderBy(e => e.At).ThenBy(e => e.Id.ToString(), StringComparer.Ordinal).LastOrDefault();
        return latest is not null && latest.Id == consentId && latest.ConsentVersion == VoiceConsentText.Version
            ? latest
            : throw new BadRequestException(VoiceErrors.CONSENT_UNKNOWN);
    }

    private async Task<float[]> DecodeAsync(Stream body, string contentType, CancellationToken ct)
    {
        await using var bounded = await EnrolmentLimits.ReadBoundedAsync(body, ct);
        var samples = await audio.ReadAsync(bounded, contentType, ct);
        return samples.Length > EnrolmentLimits.MAX_SAMPLES ? throw new BadRequestException(VoiceErrors.BAD_AUDIO) : samples;
    }

    // The consent's stored parts that are younger than 30 minutes, with their prints read. A part whose print can't be read is left out.
    private async Task<IReadOnlyList<Part>> YoungPartsAsync(Guid userId, Guid consentId, int? exceptStep = null)
    {
        var oldest = clock.GetUtcNow() - EnrolmentLimits.PartLifetime;
        var rows = await db.VoiceEnrolmentChunks.AsNoTracking().Where(c => c.UserId == userId && c.ConsentId == consentId).ToListAsync();
        return rows
            .Where(c => c.CreatedAt > oldest && c.Step != exceptStep)
            .Select(c => (Chunk: c, Print: prints.TryUnprotect(c.Print)))
            .Where(p => p.Print is not null)
            .Select(p => new Part(p.Chunk.Step, p.Chunk.SpeechMs, p.Print!))
            .ToList();
    }

    private static bool IsAlike(float[]? print, IReadOnlyList<Part> others)
        => print is null || others.Count == 0
            || VoicePrints.Cosine(print, VoicePrints.MeanNormalised(others.Select(o => o.Print).ToList())) >= EnrolmentLimits.NOT_ALIKE_BELOW;

    private async Task ReplacePartAsync(Guid userId, Guid consentId, int step, ChunkAnalysis analysis)
    {
        var print = analysis.Print ?? throw new InvalidOperationException("The analyser accepted a part without a print.");
        await using var transaction = await db.Database.BeginTransactionAsync();
        await db.VoiceEnrolmentChunks.Where(c => c.UserId == userId && c.Step == step).ExecuteDeleteAsync();
        db.VoiceEnrolmentChunks.Add(new VoiceEnrolmentChunk
        {
            Id = Guid.NewGuid(),
            UserId = userId,
            ConsentId = consentId,
            Step = step,
            Print = prints.Protect(print),
            SpeechMs = analysis.SpeechMs,
            CreatedAt = clock.GetUtcNow(),
        });
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
    }

    // The profile's print when the profile is usable (ready under the profile rules), otherwise null.
    private async Task<float[]?> UsableProfilePrintAsync(Guid userId)
    {
        var profile = await db.VoiceProfiles.AsNoTracking().SingleOrDefaultAsync(p => p.UserId == userId);
        if (profile is null)
        {
            return null;
        }

        var settings = await ReadSettingsAsync();
        var consentPolicyUrl = await db.VoiceEvents.AsNoTracking().Where(e => e.Id == profile.ConsentId).Select(e => e.PolicyUrl).SingleOrDefaultAsync();
        var print = prints.TryUnprotect(profile.Print);
        var state = VoiceProfileRules.StateOf(profile, consentPolicyUrl, settings.VoicePolicyUrl, VoiceConsentText.Version, embedder.ModelSha, print is not null);
        return VoiceProfileRules.IsUsable(state) ? print : null;
    }

    private sealed record Part(int Step, int SpeechMs, float[] Print);
}
