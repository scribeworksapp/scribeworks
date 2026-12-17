using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using ScribeWorks.WebApi.Features.Vocabulary;
using ScribeWorks.WebApi.Features.Vocabulary.Contracts;
using ScribeWorks.WebApi.Infrastructure.Mcp;

namespace ScribeWorks.WebApi.Features.Agents.Tools;

// list_vocabulary: the person's own vocabulary words. Scope read.
[McpServerToolType]
public sealed class ListVocabularyTool
{
    public const string NAME = "list_vocabulary";

    [McpServerTool(Name = NAME)]
    [Description("List the words on the person's own vocabulary — what clean-up should write and the heard-as forms it often mishears. Optional query filters by write-as or heard-as text. When there is a next page, nextCursor starts it.")]
    public Task<CallToolResult> ListVocabulary(
        IVocabularyService vocabulary,
        IToolActivity activity,
        [Description("Only words whose write-as or heard-as contains this text.")] string? query = null,
        [Description("The nextCursor of the previous page.")] string? cursor = null)
        => McpToolErrors.Run(async () =>
        {
            var skip = ListRecordingsTool.Skip(cursor);
            var page = await vocabulary.GetPageAsync(VocabularyResolver.MINE, query, skip);
            var words = page.Rows.Select(ToolVocabularyWord.From).ToList();
            var next = skip + words.Count < page.Total ? ListRecordingsTool.Cursor(skip + words.Count) : null;
            var filter = string.IsNullOrWhiteSpace(query) ? "all words" : $"\"{query.Trim()}\"";
            activity.Target(null, $"{filter} · {words.Count} of {page.Total}");
            return new ListVocabularyResult(words, page.Total, next);
        });
}