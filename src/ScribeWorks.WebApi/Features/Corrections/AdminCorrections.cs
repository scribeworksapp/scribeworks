using System.Globalization;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Features.Corrections.Contracts;
using ScribeWorks.WebApi.Features.Corrections.Data;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Corrections;

// The admin's Corrections page. Only the person's own corrections still applied count (never undone, restored or undo rows, never
// cut or detached ones), by people who have joined now (D16, D27), over the last days. While the server switch is off the figures
// are empty but the people stay joined (D30).
[RegisterPerRequest(For = typeof(IAdminCorrections))]
public class AdminCorrections(AppDbContext db, TimeProvider clock) : IAdminCorrections
{
    private const int WORDS_SHOWN = 10;
    private const int RECORDINGS_SHOWN = 10;
    private const string UNKNOWN = "Unknown";

    private static readonly CultureInfo Culture = CultureInfo.InvariantCulture;

    private static readonly CorrectionKind[] Counted = [CorrectionKind.Misheard, CorrectionKind.Cleanup, CorrectionKind.Formatting, CorrectionKind.Rewrite];

    public async Task<CorrectionsPageView> GetAsync(int days)
    {
        var settings = await db.ServerSettings.AsNoTracking().SingleAsync(s => s.Id == ServerSettings.ROW_ID);
        var joined = await db.Users.AsNoTracking().CountAsync(u => u.ImproveTranscriptionSince != null);
        var people = await db.Users.AsNoTracking().CountAsync(u => u.State == UserState.Approved);
        if (!settings.ImproveTranscriptionEnabled)
        {
            var since = settings.ImproveTranscriptionChangedAt is { } changed ? string.Create(Culture, $"Off since {changed.UtcDateTime:d MMM yyyy}") : null;
            return new CorrectionsPageView(false, since, joined, people, Totals([]), [], 0, [], [], []);
        }

        var cutoff = clock.GetUtcNow().AddDays(-days);
        var rows = await db.TranscriptCorrections.AsNoTracking()
            .Where(c => c.State == CorrectionState.Applied && Counted.Contains(c.Kind) && c.At >= cutoff)
            .Join(db.Recordings.Where(r => r.DeletedAt == null), c => c.RecordingId, r => r.Id, (c, r) => new { Correction = c, Recording = r })
            .Where(x => db.Users.Any(u => u.Id == x.Recording.UserId && u.ImproveTranscriptionSince != null))
            .Select(x => new Row(x.Correction.Kind, x.Correction.RawBefore, x.Correction.RawAfter, x.Correction.WholeLine, x.Recording.Id, x.Recording.UserId, x.Recording.Engine, x.Recording.Language, x.Recording.RecordedAt, x.Recording.RecordedOffsetMinutes, x.Recording.DurationMs))
            .ToListAsync();

        var (words, wordsTotal) = await WordsAsync(rows);
        var misheard = rows.Where(r => r.Kind == CorrectionKind.Misheard).ToList();
        var transcribed = await db.Recordings.AsNoTracking()
            .Where(r => r.DeletedAt == null && r.RecordedAt >= cutoff && db.Users.Any(u => u.Id == r.UserId && u.ImproveTranscriptionSince != null))
            .Select(r => new { r.Engine, r.Language, r.Words })
            .ToListAsync();
        return new CorrectionsPageView(
            true,
            null,
            joined,
            people,
            Totals(rows),
            words,
            wordsTotal,
            ByModel(misheard, transcribed.Select(t => (t.Engine ?? UNKNOWN, t.Words)).ToList()),
            ByLanguage(misheard, transcribed.Select(t => (LanguageOf(t.Language), t.Words)).ToList()),
            await RecordingsAsync(rows));
    }

    public async Task<CorrectionsPageView> SetEnabledAsync(bool enabled)
    {
        var settings = await db.ServerSettings.SingleAsync(s => s.Id == ServerSettings.ROW_ID);
        if (settings.ImproveTranscriptionEnabled != enabled)
        {
            settings.ImproveTranscriptionEnabled = enabled;
            settings.ImproveTranscriptionChangedAt = clock.GetUtcNow();
            await db.SaveChangesAsync();
        }

        return await GetAsync(90);
    }

    private static string LanguageOf(string? code) => code is null ? UNKNOWN : LanguageNames.NameOf(code);

    private static CorrectionTotalsView Totals(IReadOnlyList<Row> rows)
    {
        var total = rows.Count;
        int Of(CorrectionKind kind) => rows.Count(r => r.Kind == kind);
        string Percent(int count) => total == 0 ? "0%" : string.Create(Culture, $"{Math.Round(100.0 * count / total, MidpointRounding.AwayFromZero)}%");
        return new CorrectionTotalsView(
            total,
            Of(CorrectionKind.Misheard),
            Of(CorrectionKind.Cleanup),
            Of(CorrectionKind.Formatting),
            Of(CorrectionKind.Rewrite),
            total == 0 ? "0%" : $"{Percent(Of(CorrectionKind.Misheard))} of {total} corrections",
            Percent(Of(CorrectionKind.Cleanup)),
            total == 0 ? "0%" : $"{Percent(Of(CorrectionKind.Formatting))}, not counted as mistakes",
            total == 0 ? "0%" : $"{Percent(Of(CorrectionKind.Rewrite))}, left out of training");
    }

    // Words are the changed spans of misheard rows; a row whose words could not be cut out (a whole line) names no word.
    private async Task<(IReadOnlyList<CorrectedWordView> Words, int Total)> WordsAsync(List<Row> rows)
    {
        var groups = rows
            .Where(r => r.Kind == CorrectionKind.Misheard && !r.WholeLine && r.After.Length > 0)
            .GroupBy(r => r.After, StringComparer.Ordinal)
            .OrderByDescending(g => g.Count()).ThenBy(g => g.Key, StringComparer.Ordinal)
            .ToList();
        var shown = groups.Take(WORDS_SHOWN).ToList();
        var shownWords = shown.Select(g => g.Key).ToList();
        var serverTerms = (await db.VocabularyTerms.AsNoTracking().Where(t => t.OwnerUserId == null && shownWords.Contains(t.WriteAs)).Select(t => t.WriteAs).ToListAsync()).ToHashSet(StringComparer.Ordinal);
        var views = shown.Select(g => new CorrectedWordView(
            g.Key,
            g.GroupBy(r => r.Before, StringComparer.Ordinal).OrderByDescending(h => h.Count()).ThenBy(h => h.Key, StringComparer.Ordinal).Select(h => new HeardAsView(h.Key, h.Count())).ToList(),
            g.Count(),
            g.Select(r => r.RecordingId).Distinct().Count(),
            serverTerms.Contains(g.Key))).ToList();
        return (views, groups.Count);
    }

    private static List<CorrectionsByModelView> ByModel(List<Row> misheard, List<(string Name, int Words)> transcribed)
        => misheard.GroupBy(r => r.Engine ?? UNKNOWN).OrderByDescending(g => g.Count()).ThenBy(g => g.Key, StringComparer.Ordinal).Select(g =>
        {
            var words = transcribed.Where(t => t.Name == g.Key).Sum(t => t.Words);
            return new CorrectionsByModelView(g.Key, g.Count(), words, Per1000(g.Count(), words));
        }).ToList();

    private static List<CorrectionsByLanguageView> ByLanguage(List<Row> misheard, List<(string Name, int Words)> transcribed)
        => misheard.GroupBy(r => LanguageOf(r.Language)).OrderByDescending(g => g.Count()).ThenBy(g => g.Key, StringComparer.Ordinal).Select(g =>
        {
            var words = transcribed.Where(t => t.Name == g.Key).Sum(t => t.Words);
            return new CorrectionsByLanguageView(g.Key, g.Count(), words, Per1000(g.Count(), words));
        }).ToList();

    private static double Per1000(int corrections, int words) => words == 0 ? 0 : Math.Round(1000.0 * corrections / words, 1, MidpointRounding.AwayFromZero);

    // No title and no id of the recording (D26).
    private async Task<IReadOnlyList<CorrectedRecordingView>> RecordingsAsync(List<Row> rows)
    {
        var top = rows.GroupBy(r => r.RecordingId).OrderByDescending(g => g.Count()).ThenBy(g => g.Key).Take(RECORDINGS_SHOWN).ToList();
        var ownerIds = top.Select(g => g.First().UserId).Distinct().ToList();
        var owners = await db.Users.AsNoTracking().Where(u => ownerIds.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.Name);
        return top.Select(g =>
        {
            var first = g.First();
            return new CorrectedRecordingView(owners[first.UserId], RecordingLabels.Moment(first.RecordedAt, TimeSpan.FromMinutes(first.OffsetMinutes)), RecordingLabels.Length(first.DurationMs), first.Engine ?? UNKNOWN, g.Count());
        }).ToList();
    }

    private sealed record Row(CorrectionKind Kind, string Before, string After, bool WholeLine, Guid RecordingId, Guid UserId, string? Engine, string? Language, DateTimeOffset RecordedAt, int OffsetMinutes, long DurationMs);
}
