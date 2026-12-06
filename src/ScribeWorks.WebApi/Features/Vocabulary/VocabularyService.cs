using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Cleanup;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Vocabulary.Contracts;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Vocabulary;

// C-V1 to C-V4 and C-V7 on the database. VocabularyGuards has already checked the caller and the request.
[RegisterPerRequest(For = typeof(IVocabularyService))]
public sealed class VocabularyService(
    AppDbContext db,
    ICurrentUser currentUser,
    VocabularyWriter writer,
    VocabularyRows rows,
    AffectedRecordings affected,
    IVocabularyResolver resolver,
    ICleanupQueue queue,
    TimeProvider clock) : IVocabularyService
{
    private const int PAGE_SIZE = 25;
    private const int MAX_HOTWORDS = 500;

    private Guid Me => currentUser.Id ?? throw new UnauthorizedAccessException();

    public async Task<VocabularyPageView> GetPageAsync(string list, string? query, int skip)
    {
        var owner = list == VocabularyResolver.MINE ? Me : (Guid?)null;
        var all = await db.VocabularyTerms.AsNoTracking().Where(t => t.OwnerUserId == owner).ToListAsync();
        var shown = all;
        if (!string.IsNullOrWhiteSpace(query))
        {
            var needle = query.Trim();
            var matching = (await db.VocabularyHeardAs.AsNoTracking().Where(f => all.Select(t => t.Id).Contains(f.TermId)).ToListAsync())
                .Where(f => f.Text.Contains(needle, StringComparison.OrdinalIgnoreCase)).Select(f => f.TermId).ToHashSet();
            shown = [.. all.Where(t => t.WriteAs.Contains(needle, StringComparison.OrdinalIgnoreCase) || matching.Contains(t.Id))];
        }

        var page = shown.OrderByDescending(t => t.AddedAt).ThenBy(t => t.WriteAs, StringComparer.OrdinalIgnoreCase).Skip(Math.Max(skip, 0)).Take(PAGE_SIZE).ToList();
        var isAdmin = await db.Users.AsNoTracking().AnyAsync(u => u.Id == Me && u.IsAdmin);
        var mine = await db.VocabularyTerms.CountAsync(t => t.OwnerUserId == Me);
        var server = await db.VocabularyTerms.CountAsync(t => t.OwnerUserId == null);
        var built = await rows.BuildAsync(page, Me);
        return new VocabularyPageView(list, isAdmin, new VocabularyCountsView(mine, server), built, shown.Count, $"Showing {Math.Max(skip, 0) + built.Count} of {shown.Count}");
    }

    public async Task<AddTermResult> AddAsync(AddTermRequest request)
    {
        var owner = request.List == VocabularyResolver.MINE ? Me : (Guid?)null;
        var source = request.Source switch
        {
            "transcript" => VocabularySource.Transcript,
            "csv" => VocabularySource.Csv,
            _ => VocabularySource.Typed,
        };
        var outcome = await writer.AddAsync(owner, request.WriteAs!, request.HeardAs ?? [], request.Note, source, Me);
        foreach (var recordingId in (request.CleanUpRecordingIds ?? []).Distinct())
        {
            await queue.EnqueueAsync(new CleanupJob(recordingId, CleanupJobReason.VocabularyChange, RequestedByUserId: Me, TriggerTermId: outcome.Term.Id));
        }

        var term = (await rows.BuildAsync([outcome.Term], Me))[0];
        var verb = outcome.Kind == WriteKind.New ? "added" : "updated";
        var cleaning = term.CleaningCount switch
        {
            0 => "",
            1 => " 1 recording is being cleaned up again.",
            var n => $" {n} recordings are being cleaned up again.",
        };
        return new AddTermResult(term, term.CleaningCount, $"{term.WriteAs} {verb}.{cleaning} Phones get it on their next sync.");
    }

    public async Task<TermRowView> UpdateAsync(Guid id, UpdateTermRequest request)
    {
        var term = await writer.UpdateAsync(await OwnerOfAsync(id), id, request.WriteAs!, request.HeardAs ?? [], request.Note);
        return (await rows.BuildAsync([term], Me))[0];
    }

    public async Task DeleteAsync(Guid id) => await writer.DeleteAsync(await OwnerOfAsync(id), id);

    public async Task<AffectedView> AffectedAsync(IReadOnlyList<string> heard, Guid? exclude)
    {
        var result = await affected.ForUserAsync(Me, heard, exclude);
        var shown = heard.Select(f => string.Join(' ', f.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)).ToLowerInvariant())
            .Where(f => f.Length > 0).Distinct(StringComparer.Ordinal)
            .Where(f => result.Count == 0 || result.CountsByForm.ContainsKey(f))
            .Select(f => $"“{f}”");
        var forms = string.Join(" or ", shown);
        var label = result.Count switch
        {
            0 => $"No other recordings say {forms}",
            1 => $"1 other recording says {forms}",
            var n => $"{n} other recordings say {forms}",
        };
        return new AffectedView(result.Count, result.RecordingIds, label);
    }

    public async Task<RecleanResult> RecleanAsync(IReadOnlyList<Guid> recordingIds)
    {
        var wanted = recordingIds.Distinct().ToList();
        var mine = await db.Recordings.AsNoTracking().Where(r => wanted.Contains(r.Id) && r.UserId == Me && r.DeletedAt == null).Select(r => r.Id).ToListAsync();
        var busy = (await db.CleanTranscripts.AsNoTracking()
                .Where(t => mine.Contains(t.RecordingId) && (t.State == CleanTranscriptState.Queued || t.State == CleanTranscriptState.Running))
                .Select(t => t.RecordingId).ToListAsync()).ToHashSet();
        var toQueue = mine.Where(id => !busy.Contains(id)).ToList();
        foreach (var id in toQueue)
        {
            await queue.EnqueueAsync(new CleanupJob(id, CleanupJobReason.VocabularyChange, RequestedByUserId: Me));
        }
        return new RecleanResult(toQueue.Count);
    }

    public async Task<PhoneVocabularyView> PhoneAsync()
    {
        var merged = await resolver.ForUserAsync(Me);
        var ids = merged.Terms.Select(t => t.TermId).ToList();
        var addedAt = await db.VocabularyTerms.AsNoTracking().Where(t => ids.Contains(t.Id)).ToDictionaryAsync(t => t.Id, t => t.AddedAt);
        var uses = (await db.VocabularyApplications.AsNoTracking().Where(a => ids.Contains(a.TermId)).Select(a => new { a.TermId, a.Count }).ToListAsync())
            .GroupBy(a => a.TermId).ToDictionary(g => g.Key, g => g.Sum(a => a.Count));
        var recent = clock.GetUtcNow().AddHours(-24);

        var hotwords = merged.Terms
            .OrderByDescending(t => uses.GetValueOrDefault(t.TermId))
            .ThenBy(t => t.List == VocabularyResolver.MINE ? 0 : 1)
            .ThenBy(t => t.WriteAs, StringComparer.OrdinalIgnoreCase)
            .Select(t => t.WriteAs).Distinct(StringComparer.Ordinal).Take(MAX_HOTWORDS).ToList();
        var phoneRows = merged.Terms.Select(t => new PhoneTermView(
            t.TermId, t.WriteAs, t.HeardAs, t.Note, t.List, t.List == VocabularyResolver.SERVER, t.OverridesServer,
            uses.GetValueOrDefault(t.TermId) is var n and > 0 ? $"{n}×" : "0",
            addedAt.TryGetValue(t.TermId, out var added) && added > recent)).ToList();
        var mine = merged.Terms.Count(t => t.List == VocabularyResolver.MINE);
        return new PhoneVocabularyView(merged.Stamp, hotwords, new PhoneCountsView(merged.Terms.Count, mine, merged.Terms.Count - mine), phoneRows);
    }

    private async Task<Guid?> OwnerOfAsync(Guid id)
    {
        var term = await db.VocabularyTerms.AsNoTracking().SingleOrDefaultAsync(t => t.Id == id)
            ?? throw new NotFoundException("That word is not in the list.");
        return term.OwnerUserId;
    }
}
