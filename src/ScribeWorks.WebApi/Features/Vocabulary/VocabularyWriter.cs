using System.Text.RegularExpressions;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Vocabulary;

// The only writer of vocabulary rows. A list is one person's terms, or the server list when the owner is null. Forms are
// trimmed, single-spaced and lower-case; a blank form is dropped. Callers check who may edit which list.
[RegisterPerRequest]
public sealed partial class VocabularyWriter(AppDbContext db, TimeProvider clock)
{
    // Adds a term, or merges into the term of that list with the same write-as (ignoring case), adding only forms it lacks.
    public async Task<WriteOutcome> AddAsync(
        Guid? ownerUserId, string writeAs, IReadOnlyList<string> heardAs, string? note, VocabularySource source, Guid addedBy,
        CancellationToken cancellationToken = default)
    {
        var name = RequireWriteAs(writeAs);
        var forms = Forms(heardAs);
        var now = clock.GetUtcNow();

        var existing = await FindInListAsync(ownerUserId, name, cancellationToken);
        if (existing is null)
        {
            var term = new VocabularyTerm
            {
                Id = Guid.NewGuid(),
                OwnerUserId = ownerUserId,
                WriteAs = name,
                Note = Clean(note),
                Source = source,
                AddedByUserId = addedBy,
                AddedAt = now,
            };
            db.VocabularyTerms.Add(term);
            db.VocabularyHeardAs.AddRange(forms.Select(f => new VocabularyHeardAs { TermId = term.Id, Text = f, AddedAt = now }));
            await db.SaveChangesAsync(cancellationToken);
            return new WriteOutcome(WriteKind.New, forms.Count, term);
        }

        var have = await db.VocabularyHeardAs.Where(f => f.TermId == existing.Id).Select(f => f.Text).ToListAsync(cancellationToken);
        var added = forms.Except(have, StringComparer.Ordinal).ToList();
        if (added.Count == 0)
        {
            return new WriteOutcome(WriteKind.Unchanged, 0, existing);
        }
        db.VocabularyHeardAs.AddRange(added.Select(f => new VocabularyHeardAs { TermId = existing.Id, Text = f, AddedAt = now }));
        await db.SaveChangesAsync(cancellationToken);
        return new WriteOutcome(WriteKind.AddedHeardAs, added.Count, existing);
    }

    // Replaces write-as, forms and note. A form that stays keeps its AddedAt; a new one gets now.
    public async Task<VocabularyTerm> UpdateAsync(
        Guid? ownerUserId, Guid termId, string writeAs, IReadOnlyList<string> heardAs, string? note,
        CancellationToken cancellationToken = default)
    {
        var name = RequireWriteAs(writeAs);
        var forms = Forms(heardAs);
        var term = await FindAsync(ownerUserId, termId, cancellationToken);
        var clash = await FindInListAsync(ownerUserId, name, cancellationToken);
        if (clash is not null && clash.Id != term.Id)
        {
            throw new ConflictException("That word is already in the list.");
        }

        var now = clock.GetUtcNow();
        var rows = await db.VocabularyHeardAs.Where(f => f.TermId == termId).ToListAsync(cancellationToken);
        db.VocabularyHeardAs.RemoveRange(rows.Where(r => !forms.Contains(r.Text)));
        db.VocabularyHeardAs.AddRange(forms.Where(f => rows.All(r => r.Text != f)).Select(f => new VocabularyHeardAs { TermId = termId, Text = f, AddedAt = now }));
        term.WriteAs = name;
        term.Note = Clean(note);
        await db.SaveChangesAsync(cancellationToken);
        return term;
    }

    // Removes the term with its forms and applications.
    public async Task DeleteAsync(Guid? ownerUserId, Guid termId, CancellationToken cancellationToken = default)
    {
        var term = await FindAsync(ownerUserId, termId, cancellationToken);
        await db.VocabularyApplications.Where(a => a.TermId == termId).ExecuteDeleteAsync(cancellationToken);
        await db.VocabularyHeardAs.Where(f => f.TermId == termId).ExecuteDeleteAsync(cancellationToken);
        db.VocabularyTerms.Remove(term);
        await db.SaveChangesAsync(cancellationToken);
    }

    private async Task<VocabularyTerm> FindAsync(Guid? ownerUserId, Guid termId, CancellationToken cancellationToken) =>
        await db.VocabularyTerms.SingleOrDefaultAsync(t => t.Id == termId && t.OwnerUserId == ownerUserId, cancellationToken)
        ?? throw new NotFoundException("That word is not in the list.");

    // SQLite compares text exactly, so "same write-as ignoring case" is decided in memory over one list.
    private async Task<VocabularyTerm?> FindInListAsync(Guid? ownerUserId, string writeAs, CancellationToken cancellationToken) =>
        (await db.VocabularyTerms.Where(t => t.OwnerUserId == ownerUserId).ToListAsync(cancellationToken))
        .FirstOrDefault(t => t.WriteAs.Equals(writeAs, StringComparison.OrdinalIgnoreCase));

    private static string RequireWriteAs(string writeAs)
    {
        var name = SpacesRegex().Replace(writeAs?.Trim() ?? "", " ");
        return name.Length == 0 ? throw new BadRequestException("Write the word the way you want it.", "writeAs") : name;
    }

    private static List<string> Forms(IReadOnlyList<string> heardAs) => heardAs
        .Select(f => SpacesRegex().Replace(f?.Trim() ?? "", " ").ToLowerInvariant())
        .Where(f => f.Length > 0)
        .Distinct(StringComparer.Ordinal)
        .ToList();

    private static string? Clean(string? note) => string.IsNullOrWhiteSpace(note) ? null : note.Trim();

    [GeneratedRegex(@"\s+")]
    private static partial Regex SpacesRegex();
}
