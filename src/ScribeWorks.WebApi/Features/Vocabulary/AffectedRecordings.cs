using System.Text.RegularExpressions;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;

namespace ScribeWorks.WebApi.Features.Vocabulary;

// A person's own, not deleted recordings whose raw segments hold a heard-as form as a whole word (the same boundary rules as
// VocabularyPass). SQL LIKE narrows the segments first; the whole-word check runs in memory. SQLite's LIKE only ignores case
// for ASCII, so a form with other letters is narrowed by exact case and may miss a recording written in another case. LIKE also needs the
// form's single spaces to be single in the segment.
[RegisterPerRequest]
public sealed class AffectedRecordings(AppDbContext db)
{
    // since: keep only forms added after it (looked up by text among the person's and the server's forms; a form that is in
    // neither list is dropped). onlyRecordingId looks in that recording only; excludeRecordingId skips one.
    public async Task<AffectedResult> ForUserAsync(
        Guid userId, IReadOnlyList<string> forms, Guid? excludeRecordingId = null, Guid? onlyRecordingId = null,
        DateTimeOffset? since = null, CancellationToken cancellationToken = default)
    {
        var wanted = forms.Select(f => Normalise(f)).Where(f => f.Length > 0).Distinct(StringComparer.Ordinal).ToList();
        if (since is { } after)
        {
            var rows = await db.VocabularyHeardAs.AsNoTracking()
                .Where(f => wanted.Contains(f.Text) && db.VocabularyTerms.Any(t => t.Id == f.TermId && (t.OwnerUserId == userId || t.OwnerUserId == null)))
                .Select(f => new { f.Text, f.AddedAt })
                .ToListAsync(cancellationToken);
            var recent = rows.Where(r => r.AddedAt > after).Select(r => r.Text).ToHashSet(StringComparer.Ordinal);
            wanted = wanted.Where(recent.Contains).ToList();
        }

        var useILike = db.Database.IsNpgsql();
        var byRecording = new Dictionary<Guid, HashSet<string>>();
        foreach (var form in wanted)
        {
            var like = $"%{EscapeLike(form)}%";
            var segments = db.RecordingSegments.AsNoTracking()
                .Where(s => useILike ? EF.Functions.ILike(s.Text, like, "\\") : EF.Functions.Like(s.Text, like, "\\"))
                .Join(db.Recordings.AsNoTracking().Where(r => r.UserId == userId && r.DeletedAt == null),
                    s => s.RecordingId, r => r.Id, (s, r) => new { s.RecordingId, s.Text });
            if (onlyRecordingId is { } only)
            {
                segments = segments.Where(x => x.RecordingId == only);
            }
            if (excludeRecordingId is { } skip)
            {
                segments = segments.Where(x => x.RecordingId != skip);
            }

            var regex = WholeWord(form);
            var hits = (await segments.Select(x => new { x.RecordingId, x.Text }).ToListAsync(cancellationToken))
                .Where(hit => regex.IsMatch(hit.Text)).Select(hit => hit.RecordingId);
            foreach (var recordingId in hits)
            {
                if (!byRecording.TryGetValue(recordingId, out var found))
                {
                    byRecording[recordingId] = found = new HashSet<string>(StringComparer.Ordinal);
                }
                found.Add(form);
            }
        }

        var ids = byRecording.Keys.ToList();
        var order = ids.Count == 0
            ? []
            : await db.Recordings.AsNoTracking().Where(r => ids.Contains(r.Id)).Select(r => new { r.Id, r.UploadedAt }).ToListAsync(cancellationToken);
        var ordered = order.OrderBy(r => r.UploadedAt).ThenBy(r => r.Id).Select(r => r.Id).ToList();
        var counts = wanted
            .Select(f => (Form: f, Count: byRecording.Values.Count(v => v.Contains(f))))
            .Where(x => x.Count > 0)
            .ToDictionary(x => x.Form, x => x.Count, StringComparer.Ordinal);
        return new AffectedResult(ordered.Count, ordered, counts);
    }

    // The boundary rules of VocabularyPass: no letter, digit or underscore either side, and no letter-hyphen/apostrophe-letter
    // join; a form of several words matches across any run of spaces.
    private static Regex WholeWord(string form)
    {
        var pattern = string.Join(@"\s+", form.Split(' ').Select(Regex.Escape));
        return new Regex(
            $@"(?<![\p{{L}}\p{{N}}_])(?<![\p{{L}}\p{{N}}][-'’])(?:{pattern})(?![\p{{L}}\p{{N}}_])(?![-'’][\p{{L}}\p{{N}}])",
            RegexOptions.IgnoreCase | RegexOptions.CultureInvariant,
            TimeSpan.FromSeconds(2));
    }

    private static string Normalise(string form) => string.Join(' ', form.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)).ToLowerInvariant();

    private static string EscapeLike(string text) => text.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_");
}
