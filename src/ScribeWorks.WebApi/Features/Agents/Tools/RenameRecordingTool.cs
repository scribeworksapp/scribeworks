using System.ComponentModel;
using System.ComponentModel.DataAnnotations;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using ScribeWorks.WebApi.Features.Agents.OAuth;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Infrastructure;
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
    public Task<CallToolResult> RenameRecording(
        IAgentRecordings recordings,
        IRecordingService recordingService,
        RecordingLinks links,
        IToolActivity activity,
        [Description("The recording's id.")] string recording,
        [Description("The new title, 1 to 200 characters.")][StringLength(Recording.TITLE_MAX, MinimumLength = 1)] string title)
        => McpToolErrors.Run(async () =>
        {
            // The person's own, not deleted: checked here first, because the service would open a shared recording (D28).
            var current = await recordings.OwnAsync(recording);
            activity.Target(current.Id, current.Title);
            var trimmed = title?.Trim() ?? "";
            if (trimmed.Length is < 1 or > Recording.TITLE_MAX)
            {
                throw new BadRequestException($"title must be 1 to {Recording.TITLE_MAX} characters.");
            }

            var renamed = await recordingService.RenameAsync(current.Id, trimmed);
            activity.Target(current.Id, $"{current.Title} → {renamed.Title}");
            return new RenameRecordingResult(new ToolRecording(renamed.Id, renamed.Title, links.For(renamed.Id)));
        });
}
