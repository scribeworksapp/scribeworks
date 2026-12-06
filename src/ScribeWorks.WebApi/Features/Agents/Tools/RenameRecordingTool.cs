using System.ComponentModel;
using System.ComponentModel.DataAnnotations;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using ScribeWorks.WebApi.Features.Agents.OAuth;
using ScribeWorks.WebApi.Infrastructure.Mcp;

namespace ScribeWorks.WebApi.Features.Agents.Tools;

// rename_recording: the only write. Scope rename, which RequiredScopeFilter checks before the body runs.
[McpServerToolType]
public sealed class RenameRecordingTool
{
    public const string NAME = "rename_recording";

    [McpServerTool(Name = NAME)]
    [RequiresScope(OAuthScopes.RENAME)]
    [Description("Rename one of the person's own recordings. This changes the title they see.")]
#pragma warning disable S1135, S1172
    // TODO: real rename_recording
    public Task<CallToolResult> RenameRecording(
        [Description("The recording's id.")] string recording,
        [Description("The new title, 1 to 200 characters.")][StringLength(200, MinimumLength = 1)] string title)
        => McpToolErrors.Run(() => Task.FromResult(new RenameRecordingResult(new ToolRecording(
            FakeToolData.RecordingId,
            FakeToolData.TITLE,
            FakeToolData.URL))));
#pragma warning restore S1135, S1172
}
