using System.Globalization;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Cleanup.Text;
using ScribeWorks.WebApi.Features.Vocabulary.Contracts;

namespace ScribeWorks.WebApi.Features.Vocabulary;

// Builds TermRowView rows (and the labels they carry) for a set of terms, with one query per kind of fact.
[RegisterPerRequest]
public sealed class VocabularyRows(AppDbContext db, TimeProvider clock)
{
    private static readonly CultureInfo Culture = CultureInfo.InvariantCulture;

    public static string AppliedLabel(int uses, int recordings)
    {
        if (recordings == 0)
        {
            return "0";
        }
        return $"{uses} in {recordings} {(recordings == 1 ? "recording" : "recordings")}";
    }

    public async Task<List<TermRowView>> BuildAsync(IReadOnlyList<VocabularyTerm> terms, Guid callerId, CancellationToken cancellationToken = default)
    {
        var ids = terms.Select(t => t.Id).ToList();
        var forms = (await db.VocabularyHeardAs.AsNoTracking().Where(f => ids.Contains(f.TermId)).OrderBy(f => f.AddedAt).ThenBy(f => f.Text)
                .Select(f => new { f.TermId, f.Text }).ToListAsync(cancellationToken))
            .ToLookup(f => f.TermId, f => f.Text);
        var applied = (await db.VocabularyApplications.AsNoTracking().Where(a => ids.Contains(a.TermId))
                .Select(a => new { a.TermId, a.Count, a.LastAppliedAt }).ToListAsync(cancellationToken))
            .ToLookup(a => a.TermId);
        var triggered = (await db.CleanTranscripts.AsNoTracking()
                .Where(t => t.TriggerTermId != null && ids.Contains(t.TriggerTermId.Value) && (t.State == CleanTranscriptState.Queued || t.State == CleanTranscriptState.Running))
                .Select(t => t.TriggerTermId!.Value).ToListAsync(cancellationToken))
            .GroupBy(id => id).ToDictionary(g => g.Key, g => g.Count());
        var authorIds = terms.Select(t => t.AddedByUserId).Distinct().ToList();
        var authors = await db.Users.AsNoTracking().Where(u => authorIds.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.Name, cancellationToken);
        var serverNames = (await db.VocabularyTerms.AsNoTracking().Where(t => t.OwnerUserId == null).Select(t => t.WriteAs).ToListAsync(cancellationToken))
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        return [.. terms.Select(term =>
        {
            var heard = forms[term.Id].ToList();
            var uses = applied[term.Id].ToList();
            List<string> flags = [];
            if (heard.Any(CommonWords.Contains))
            {
                flags.Add("commonWord");
            }
            if (term.OwnerUserId != null && serverNames.Contains(term.WriteAs))
            {
                flags.Add("overridesServer");
            }
            if (heard.Count == 0)
            {
                flags.Add("spellingOnly");
            }
            return new TermRowView(
                term.Id,
                term.WriteAs,
                heard,
                term.Note,
                AppliedLabel(uses.Sum(a => a.Count), uses.Count),
                uses.Count == 0 ? "—" : uses.Max(a => a.LastAppliedAt).ToString("ddd d MMM", Culture),
                AddedLabel(term),
                term.AddedByUserId == callerId ? "You" : authors.GetValueOrDefault(term.AddedByUserId, "Someone"),
                flags,
                triggered.GetValueOrDefault(term.Id));
        })];
    }

    private string AddedLabel(VocabularyTerm term)
    {
        var when = clock.GetUtcNow() - term.AddedAt < TimeSpan.FromMinutes(1) ? "Just now" : term.AddedAt.ToString("d MMM", Culture);
        var how = term.Source switch
        {
            VocabularySource.Transcript => "from a transcript",
            VocabularySource.Csv => "CSV",
            _ => "typed",
        };
        return $"{when} · {how}";
    }
}
