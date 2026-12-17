using System.ComponentModel;
using Microsoft.EntityFrameworkCore;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.OAuth;
using ScribeWorks.WebApi.Features.Vocabulary;
using ScribeWorks.WebApi.Features.Vocabulary.Contracts;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;
using ScribeWorks.WebApi.Infrastructure.Mcp;

namespace ScribeWorks.WebApi.Features.Agents.Tools;

// update_vocabulary_word: change one word on the person's own list. Scope rename.
[McpServerToolType]
public sealed class UpdateVocabularyWordTool
{
    public const string NAME = "update_vocabulary_word";

    public const string NO_WORD = "That word isn't in your vocabulary.";

    [McpServerTool(Name = NAME)]
    [RequiresScope(OAuthScopes.RENAME)]
    [Description("Change a word on the person's own vocabulary. Clean-up then writes the word this way on their recordings. When cleanUpAgain is true, their recordings whose raw text has a heard-as form are cleaned up again.")]
    public Task<CallToolResult> UpdateVocabularyWord(
        IVocabularyService vocabulary,
        VocabularyGuards guards,
        AppDbContext db,
        ICurrentUser currentUser,
        IToolActivity activity,
        [Description("The word's id.")] string word,
        [Description("The spelling clean-up should use.")] string? writeAs = null,
        [Description("Forms clean-up often hears instead.")] string[]? heardAs = null,
        [Description("A short note for the person only.")] string? note = null,
        [Description("When true, clean up again the person's recordings whose raw text has a heard-as form.")] bool cleanUpAgain = false)
        => McpToolErrors.Run(async () =>
        {
            if (!Guid.TryParse(word, out var id))
            {
                throw new NotFoundException(NO_WORD);
            }

            var me = currentUser.Id ?? throw new InvalidOperationException("A tool always runs for a signed-in person.");
            var term = await db.VocabularyTerms.AsNoTracking().SingleOrDefaultAsync(t => t.Id == id);
            if (term == null || term.OwnerUserId != me)
            {
                throw new NotFoundException(NO_WORD);
            }

            var existingHeard = await db.VocabularyHeardAs.AsNoTracking()
                .Where(f => f.TermId == id)
                .OrderBy(f => f.Text)
                .Select(f => f.Text)
                .ToListAsync();
            var mergedWriteAs = writeAs ?? term.WriteAs;
            var mergedHeard = (IReadOnlyList<string>)(heardAs ?? existingHeard.ToArray());
            var mergedNote = note ?? term.Note;
            activity.Target(null, term.WriteAs);
            var change = new UpdateTermRequest(mergedWriteAs, mergedHeard, mergedNote);
            await guards.CheckChangeAsync(id, change);
            var row = await vocabulary.UpdateAsync(id, change);
            var cleaningQueued = 0;
            if (cleanUpAgain)
            {
                var affected = await vocabulary.AffectedAsync(mergedHeard, null);
                if (affected.RecordingIds.Count > 0)
                {
                    await guards.CheckRecleanAsync(new RecleanRequest(affected.RecordingIds));
                    cleaningQueued = (await vocabulary.RecleanAsync(affected.RecordingIds)).Queued;
                }
            }

            activity.Target(null, $"{term.WriteAs} → {row.WriteAs}");
            return new UpdateVocabularyWordResult(ToolVocabularyWord.From(row), cleaningQueued);
        });
}