using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using ScribeWorks.WebApi.Features.Agents.OAuth;
using ScribeWorks.WebApi.Features.Vocabulary;
using ScribeWorks.WebApi.Features.Vocabulary.Contracts;
using ScribeWorks.WebApi.Infrastructure.Mcp;

namespace ScribeWorks.WebApi.Features.Agents.Tools;

// add_vocabulary_word: a word on the person's own list. Scope rename.
[McpServerToolType]
public sealed class AddVocabularyWordTool
{
    public const string NAME = "add_vocabulary_word";

    [McpServerTool(Name = NAME)]
    [RequiresScope(OAuthScopes.RENAME)]
    [Description("Add a word to the person's own vocabulary. Clean-up then writes the word this way on their recordings. When cleanUpAgain is true, their recordings whose raw text has a heard-as form are cleaned up again.")]
    public Task<CallToolResult> AddVocabularyWord(
        IVocabularyService vocabulary,
        VocabularyGuards guards,
        IToolActivity activity,
        [Description("The spelling clean-up should use.")] string writeAs,
        [Description("Forms clean-up often hears instead.")] string[]? heardAs = null,
        [Description("A short note for the person only.")] string? note = null,
        [Description("When true, clean up again the person's recordings whose raw text has a heard-as form.")] bool cleanUpAgain = false)
        => McpToolErrors.Run(async () =>
        {
            var forms = heardAs ?? [];
            var cleanUpIds = cleanUpAgain
                ? (await vocabulary.AffectedAsync(forms, null)).RecordingIds
                : (IReadOnlyList<Guid>)[];
            var request = new AddTermRequest(VocabularyResolver.MINE, writeAs, forms, note, "typed", null, cleanUpIds);
            await guards.CheckAddAsync(request);
            var result = await vocabulary.AddAsync(request);
            activity.Target(null, result.Term.WriteAs);
            return new AddVocabularyWordResult(ToolVocabularyWord.From(result.Term), result.CleaningCount);
        });
}