using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Webhooks.Delivery;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Mcp;

namespace ScribeWorks.WebApi.Features.Agents.Tools;

// get_audio_link: a one-hour link to one of the person's own recordings' audio (SCR-1540). The bytes go from the link to disk,
// never through the model. The link is a webhook fetch link sealed for agents, so it needs no sign-in. Scope read.
[McpServerToolType]
public sealed class GetAudioLinkTool
{
    public const string NAME = "get_audio_link";

    [McpServerTool(Name = NAME)]
    [Description("Get a link to the audio of one of the person's own recordings, for example to save it with curl -o so the bytes never pass through you. The link needs no sign-in and stops working at expiresAt, one hour after it is issued; ask again for a new one. The result also has the contentType, a suggested fileName and the recording's duration. A recording with no audio stored gives an error.")]
    public Task<CallToolResult> GetAudioLink(
        IAgentRecordings recordings,
        IFetchLinks fetchLinks,
        IPublicUrls urls,
        IToolActivity activity,
        [Description("The recording's id.")] string recording)
        => McpToolErrors.Run(async () =>
        {
            var r = await recordings.OwnAsync(recording);
            activity.Target(r.Id, r.Title);
            if (r.AudioBlobKey == null || r.AudioContentType == null)
            {
                throw new NotFoundException(McpToolErrors.NO_AUDIO);
            }

            var link = fetchLinks.IssueForAgent(r.Id);
            return new GetAudioLinkResult(
                r.Id,
                $"{urls.Base}/api/hooks/fetch/{link.Token}",
                link.ExpiresAt,
                r.AudioContentType,
                RecordingLabels.DownloadName(r.Title, r.AudioContentType),
                r.DurationMs,
                ListRecordingsTool.Duration(r.DurationMs));
        });
}
