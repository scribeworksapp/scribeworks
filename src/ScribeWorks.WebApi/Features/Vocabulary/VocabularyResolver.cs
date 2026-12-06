using System.Security.Cryptography;
using System.Text;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;

namespace ScribeWorks.WebApi.Features.Vocabulary;

// Yours wins (D5): a server term with the same WriteAs (ignoring case) as one of yours is dropped, and a heard-as form that
// both lists have goes to your term only. A server term left with no forms because of that is dropped too; one that never had
// forms (spelling only) stays. Terms come back mine first, then by WriteAs, so the order never depends on row order.
[RegisterPerRequest(For = typeof(IVocabularyResolver))]
public sealed class VocabularyResolver(AppDbContext db) : IVocabularyResolver
{
    public const string MINE = "mine";

    public const string SERVER = "server";

    public async Task<MergedVocabulary> ForUserAsync(Guid userId, CancellationToken cancellationToken = default)
    {
        var terms = await db.VocabularyTerms.AsNoTracking()
            .Where(t => t.OwnerUserId == userId || t.OwnerUserId == null)
            .Select(t => new { t.Id, t.OwnerUserId, t.WriteAs, t.Note })
            .ToListAsync(cancellationToken);
        var ids = terms.Select(t => t.Id).ToList();
        var forms = (await db.VocabularyHeardAs.AsNoTracking().Where(f => ids.Contains(f.TermId)).Select(f => new { f.TermId, f.Text }).ToListAsync(cancellationToken))
            .ToLookup(f => f.TermId, f => f.Text);

        var mine = terms.Where(t => t.OwnerUserId == userId).ToList();
        var myWriteAs = mine.Select(t => t.WriteAs).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var myForms = mine.SelectMany(t => forms[t.Id]).ToHashSet(StringComparer.Ordinal);
        var overriding = new HashSet<Guid>();

        var merged = new List<MergedTerm>();
        foreach (var term in mine)
        {
            var theirs = terms.Any(s => s.OwnerUserId == null
                && (s.WriteAs.Equals(term.WriteAs, StringComparison.OrdinalIgnoreCase) || forms[s.Id].Any(forms[term.Id].Contains)));
            if (theirs)
            {
                overriding.Add(term.Id);
            }
        }
        merged.AddRange(mine.Select(t => new MergedTerm(t.Id, t.WriteAs, Sorted(forms[t.Id]), MINE, overriding.Contains(t.Id), t.Note)));
        foreach (var term in terms.Where(t => t.OwnerUserId == null && !myWriteAs.Contains(t.WriteAs)))
        {
            var own = forms[term.Id].ToList();
            var kept = own.Where(f => !myForms.Contains(f)).ToList();
            if (own.Count > 0 && kept.Count == 0)
            {
                continue;
            }
            merged.Add(new MergedTerm(term.Id, term.WriteAs, Sorted(kept), SERVER, false, term.Note));
        }

        var ordered = merged
            .OrderBy(t => t.List == MINE ? 0 : 1)
            .ThenBy(t => t.WriteAs, StringComparer.OrdinalIgnoreCase)
            .ThenBy(t => t.TermId)
            .ToList();
        return new MergedVocabulary(ordered, StampOf(ordered));
    }

    // A stable hash of the list's content, whatever order the rows came in.
    public static string StampOf(IEnumerable<MergedTerm> terms)
    {
        var lines = terms
            .Select(t => $"{t.TermId:N}|{t.List}|{t.WriteAs}|{string.Join('\u001f', t.HeardAs.Order(StringComparer.Ordinal))}")
            .Order(StringComparer.Ordinal);
        var hash = SHA256.HashData(Encoding.UTF8.GetBytes(string.Join('\n', lines)));
        return Convert.ToHexStringLower(hash.AsSpan(0, 8));
    }

    private static List<string> Sorted(IEnumerable<string> forms) => [.. forms.Order(StringComparer.Ordinal)];
}
