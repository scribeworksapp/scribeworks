using System.Text.RegularExpressions;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Cleanup.Text;
using ScribeWorks.WebApi.Features.Vocabulary.Contracts;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Vocabulary;

// C-V5 and C-V6. Every row is judged against the list as it is plus the rows above it, so preview and import agree. Import writes
// through VocabularyWriter in one transaction and only reports the recordings that say the new forms: it queues nothing (D6).
[RegisterPerRequest(For = typeof(IVocabularyImport))]
public sealed partial class VocabularyImport(AppDbContext db, ICurrentUser currentUser, VocabularyWriter writer, AffectedRecordings affected) : IVocabularyImport
{
    private static readonly string[] Header = ["write_as", "heard_as", "note"];

    public async Task<ImportPreviewView> PreviewAsync(ImportRequest request)
    {
        var rows = await PlanAsync(request);
        var changing = rows.Count(r => r.Changes);
        return new ImportPreviewView(
            rows.Select(r => new ImportRowView(r.RowNumber, r.WriteAs, r.HeardAs, r.Outcome, r.Label, r.CommonWord)).ToList(),
            SummaryOf(rows),
            changing);
    }

    public async Task<ImportResultView> ImportAsync(ImportRequest request)
    {
        var rows = await PlanAsync(request);
        var owner = OwnerOf(request.List!);
        var userId = currentUser.Id!.Value;

        await using var transaction = await db.Database.BeginTransactionAsync();
        foreach (var row in rows.Where(r => r.Changes))
        {
            await writer.AddAsync(owner, row.WriteAs, row.HeardAs, row.Note, VocabularySource.Csv, userId);
        }
        await transaction.CommitAsync();

        var forms = rows.Where(r => r.Changes).SelectMany(r => r.NewForms).Distinct(StringComparer.Ordinal).ToList();
        var found = forms.Count == 0 ? null : await affected.ForUserAsync(userId, forms);
        var view = new AffectedView(found?.Count ?? 0, found?.RecordingIds ?? [], AffectedLabel(found?.Count ?? 0, forms));
        return new ImportResultView(rows.Count(r => r.Outcome == ImportRowOutcome.NEW), rows.Count(r => r.Outcome == ImportRowOutcome.ADDS_HEARD_AS), view);
    }

    public async Task<string> ExportAsync(string list)
    {
        var owner = OwnerOf(list);
        var terms = await db.VocabularyTerms.AsNoTracking().Where(t => t.OwnerUserId == owner).ToListAsync();
        var ids = terms.Select(t => t.Id).ToList();
        var forms = (await db.VocabularyHeardAs.AsNoTracking().Where(f => ids.Contains(f.TermId)).Select(f => new { f.TermId, f.Text }).ToListAsync())
            .ToLookup(f => f.TermId, f => f.Text);

        IEnumerable<IReadOnlyList<string>> rows = [Header];
        rows = rows.Concat(terms
            .OrderBy(t => t.WriteAs, StringComparer.OrdinalIgnoreCase)
            .ThenBy(t => t.WriteAs, StringComparer.Ordinal)
            .Select(t => (IReadOnlyList<string>)[t.WriteAs, string.Join('|', forms[t.Id].Order(StringComparer.Ordinal)), t.Note ?? string.Empty]));
        return VocabularyCsv.Write(rows);
    }

    private Guid? OwnerOf(string list) => list == VocabularyResolver.SERVER ? null : currentUser.Id;

    private async Task<List<ImportRowOutcome>> PlanAsync(ImportRequest request)
    {
        var records = VocabularyCsv.Parse(request.Csv!);
        if (records.Count == 0 || !HasHeader(records[0]))
        {
            throw new BadRequestException("The first line must be write_as,heard_as,note.", "csv");
        }

        var owner = OwnerOf(request.List!);
        var terms = await db.VocabularyTerms.AsNoTracking().Where(t => t.OwnerUserId == owner).Select(t => new { t.Id, t.WriteAs }).ToListAsync();
        var ids = terms.Select(t => t.Id).ToList();
        var have = (await db.VocabularyHeardAs.AsNoTracking().Where(f => ids.Contains(f.TermId)).Select(f => new { f.TermId, f.Text }).ToListAsync())
            .ToLookup(f => f.TermId, f => f.Text);
        var known = terms.ToDictionary(t => t.WriteAs, t => have[t.Id].ToHashSet(StringComparer.Ordinal), StringComparer.OrdinalIgnoreCase);

        var rows = new List<ImportRowOutcome>();
        foreach (var record in records.Skip(1))
        {
            rows.Add(Judge(record, known));
        }
        return rows;
    }

    private static ImportRowOutcome Judge(VocabularyCsv.Record record, Dictionary<string, HashSet<string>> known)
    {
        var writeAs = record.Fields.Count > 0 ? Spaces(record.Fields[0]) : string.Empty;
        var forms = record.Fields.Count > 1
            ? record.Fields[1].Split('|').Select(f => Spaces(f).ToLowerInvariant()).Where(f => f.Length > 0).Distinct(StringComparer.Ordinal).ToList()
            : [];
        var note = record.Fields.Count > 2 && !string.IsNullOrWhiteSpace(record.Fields[2]) ? record.Fields[2].Trim() : null;

        var problem = ProblemOf(record, writeAs, forms, note);
        if (problem != null)
        {
            return new ImportRowOutcome(record.Line, writeAs, forms, note, ImportRowOutcome.PROBLEM, $"Row {record.Line} · {problem}", false, []);
        }

        var common = forms.Any(CommonWords.Contains);
        var commonLabel = common ? " · common word" : string.Empty;
        if (!known.TryGetValue(writeAs, out var existing))
        {
            known[writeAs] = forms.ToHashSet(StringComparer.Ordinal);
            return new ImportRowOutcome(record.Line, writeAs, forms, note, ImportRowOutcome.NEW, $"New{commonLabel}", common, forms);
        }

        var added = forms.Where(f => !existing.Contains(f)).ToList();
        if (added.Count == 0)
        {
            return new ImportRowOutcome(record.Line, writeAs, forms, note, ImportRowOutcome.SKIPPED, "Skipped · already there", common, []);
        }
        existing.UnionWith(added);
        return new ImportRowOutcome(record.Line, writeAs, forms, note, ImportRowOutcome.ADDS_HEARD_AS, $"Adds {added.Count} heard-as{commonLabel}", common, added);
    }

    private static string? ProblemOf(VocabularyCsv.Record record, string writeAs, List<string> forms, string? note)
    {
        if (record.Problem != null)
        {
            return record.Problem;
        }
        if (record.Fields.Count > Header.Length)
        {
            return "more than 3 columns";
        }
        if (writeAs.Length == 0)
        {
            return "no write-as";
        }
        if (writeAs.Length > VocabularyGuards.MAX_WRITE_AS)
        {
            return "write-as too long";
        }
        if (forms.Count > VocabularyGuards.MAX_FORMS)
        {
            return "more than 20 heard-as forms";
        }
        if (forms.Any(f => f.Length > VocabularyGuards.MAX_WRITE_AS))
        {
            return "heard-as too long";
        }
        return note is { Length: > VocabularyGuards.MAX_NOTE } ? "note too long" : null;
    }

    private static bool HasHeader(VocabularyCsv.Record first) =>
        first.Problem == null && first.Fields.Count > 0 && Spaces(first.Fields[0]).Equals(Header[0], StringComparison.OrdinalIgnoreCase);

    private static string SummaryOf(List<ImportRowOutcome> rows)
    {
        var parts = new[]
        {
            (rows.Count(r => r.Outcome == ImportRowOutcome.NEW), "new"),
            (rows.Count(r => r.Outcome == ImportRowOutcome.ADDS_HEARD_AS), "adds heard-as forms"),
            (rows.Count(r => r.Outcome == ImportRowOutcome.SKIPPED), "skipped"),
            (rows.Count(r => r.Outcome == ImportRowOutcome.PROBLEM), rows.Count(r => r.Outcome == ImportRowOutcome.PROBLEM) == 1 ? "problem" : "problems"),
        };
        var shown = parts.Where(p => p.Item1 > 0).Select(p => $"{p.Item1} {p.Item2}").ToList();
        return shown.Count == 0 ? "Nothing to import." : string.Join(" · ", shown) + ".";
    }

    private static string AffectedLabel(int count, List<string> forms)
    {
        if (count == 0)
        {
            return "No recordings to clean up again";
        }
        var says = count == 1 ? "recording says" : "recordings say";
        return forms.Count == 1 ? $"{count} {says} “{forms[0]}”" : $"{count} {says} one of the new heard-as forms";
    }

    private static string Spaces(string text) => SpacesRegex().Replace(text.Trim(), " ");

    [GeneratedRegex(@"\s+")]
    private static partial Regex SpacesRegex();
}
