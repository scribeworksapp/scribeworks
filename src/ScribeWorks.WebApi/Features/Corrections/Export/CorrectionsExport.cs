using System.Globalization;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Features.Corrections.Contracts;
using ScribeWorks.WebApi.Features.Corrections.Data;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Corrections.Export;

[RegisterPerRequest(For = typeof(ICorrectionsExport))]
public class CorrectionsExport(AppDbContext db, TimeProvider clock) : ICorrectionsExport
{
    public async Task<ExportSelection> SelectAsync(int days)
    {
        var settings = await db.ServerSettings.AsNoTracking().SingleAsync(s => s.Id == ServerSettings.ROW_ID);
        if (!settings.ImproveTranscriptionEnabled)
        {
            throw new ConflictException(ImproveTranscription.IMPROVE_TRANSCRIPTION_OFF);
        }

        var clamped = Math.Clamp(days, 1, AdminCorrections.MAX_DAYS);
        var cutoff = clock.GetUtcNow().AddDays(-clamped);

        // Recordings that have a row which could make a line a candidate: the people filter is the page's, plus not deleted and audio on the server (D22).
        var recordings = await db.TranscriptCorrections.AsNoTracking()
            .Where(c => (c.State == CorrectionState.Applied || c.State == CorrectionState.Cut) && c.Kind != CorrectionKind.Undo && c.Kind != CorrectionKind.Formatting && c.Kind != CorrectionKind.Rewrite && c.At >= cutoff)
            .Select(c => c.RecordingId).Distinct()
            .Join(db.Recordings.Where(r => r.DeletedAt == null && r.AudioBlobKey != null), id => id, r => r.Id, (id, r) => r)
            .Where(r => db.Users.Any(u => u.Id == r.UserId && u.State == UserState.Approved && u.ImproveTranscriptionSince != null))
            .ToListAsync();
        var ids = recordings.Select(r => r.Id).ToList();
        var rows = (await db.TranscriptCorrections.AsNoTracking().Where(c => ids.Contains(c.RecordingId)).ToListAsync()).ToLookup(c => c.RecordingId);
        var indexes = rows.SelectMany(g => g).Select(c => c.SegmentIndex).Distinct().ToList();
        var segments = (await db.RecordingSegments.AsNoTracking().Where(s => ids.Contains(s.RecordingId) && indexes.Contains(s.Index)).ToListAsync()).ToDictionary(s => (s.RecordingId, s.Index));
        var cleans = (await db.CleanSegments.AsNoTracking().Where(s => ids.Contains(s.RecordingId) && indexes.Contains(s.Index)).Select(s => new { s.RecordingId, s.Index, s.Text }).ToListAsync()).ToDictionary(s => (s.RecordingId, s.Index), s => s.Text);
        var latestRuns = (await db.TranscriptionRuns.AsNoTracking().Where(r => ids.Contains(r.RecordingId)).ToListAsync())
            .GroupBy(r => r.RecordingId).ToDictionary(g => g.Key, g => g.OrderByDescending(r => r.CreatedAt).First());

        var leftOut = new Dictionary<string, int>();
        var chosen = new List<(Recording Recording, TranscriptionRun Run, List<ExportedLine> Lines)>();
        foreach (var recording in recordings.OrderBy(r => r.RecordedAt).ThenBy(r => r.Id))
        {
            if (!latestRuns.TryGetValue(recording.Id, out var run))
            {
                continue;
            }

            var all = rows[recording.Id].ToList();
            var byId = all.ToDictionary(r => r.Id);
            var lines = new List<ExportedLine>();
            foreach (var index in all.Where(c => c.TranscriptionRunId == run.Id).Select(c => c.SegmentIndex).Distinct().Order())
            {
                segments.TryGetValue((recording.Id, index), out var segment);
                var clean = cleans.TryGetValue((recording.Id, index), out var text) ? text : null;
                var result = ExportLines.Build(new ExportLineInput(index, segment?.Text, segment?.StartMs ?? 0, segment?.EndMs ?? 0, clean, segment?.Language, recording.Language, all, run.Id, cutoff), byId);
                if (result.Line is { } line)
                {
                    lines.Add(line);
                }
                else if (result.LeftOut is { } reason)
                {
                    leftOut[reason] = leftOut.GetValueOrDefault(reason) + 1;
                }
            }

            if (lines.Count > 0)
            {
                chosen.Add((recording, run, lines));
            }
        }

        var people = new Dictionary<Guid, string>();
        var exported = chosen.Select((c, i) =>
        {
            var recordingId = string.Create(CultureInfo.InvariantCulture, $"r{i + 1:0000}");
            if (!people.TryGetValue(c.Recording.UserId, out var person))
            {
                person = string.Create(CultureInfo.InvariantCulture, $"p{people.Count + 1:00}");
                people[c.Recording.UserId] = person;
            }

            var run = new ExportRun(
                c.Run.Engine ?? c.Recording.Engine, c.Run.ModelFileVersion, c.Run.Source.ToString().ToLowerInvariant(), c.Run.PhoneName, c.Run.AppVersion, c.Run.OsVersion, c.Run.VocabularyHints);
            var lines = c.Lines.OrderBy(l => l.StartMs).ThenBy(l => l.Index).Select(l => new ExportLine(
                string.Create(CultureInfo.InvariantCulture, $"{recordingId}-l{l.Index:0000}"),
                l.Index, l.StartMs, l.EndMs, l.Text, l.HeardText, l.CleanText, l.Language, l.Changes, run, l.CleanupMode, l.CleanupModel)).ToList();
            return new ExportRecording(recordingId, person, c.Recording.AudioBlobKey!, lines);
        }).ToList();

        var left = new[] { ExportLines.SPLIT_CUT, ExportLines.HISTORY_INCONSISTENT, ExportLines.NO_TIME_SPAN }
            .Where(leftOut.ContainsKey).Select(reason => new ExportLeftOut(reason, leftOut[reason])).ToList();
        return new ExportSelection(clamped, exported, left);
    }

    public async Task<CorrectionsExportView?> SummaryAsync(int days)
    {
        var settings = await db.ServerSettings.AsNoTracking().SingleAsync(s => s.Id == ServerSettings.ROW_ID);
        if (!settings.ImproveTranscriptionEnabled)
        {
            return null;
        }

        return ExportLabels.ViewOf(await SelectAsync(days));
    }
}
