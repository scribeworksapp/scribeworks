using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Tags;
using ScribeWorks.WebApi.Infrastructure.Mcp;

namespace ScribeWorks.WebApi.Features.Agents.Tools;

// get_recording: one of the person's own recordings, with the number of transcript pages. Scope read.
[McpServerToolType]
public sealed class GetRecordingTool
{
    public const string NAME = "get_recording";

    [McpServerTool(Name = NAME)]
    [Description("Get one of the person's own recordings: when it was made, how long it is, where it came from, its language and how many 15-minute pages of transcript get_transcript returns, and who spoke (its speakers, with the ids rename_speaker takes), and its tags.")]
    public Task<CallToolResult> GetRecording(
        IAgentRecordings recordings,
        IAgentSpeakers speakers,
        IRecordingTags tags,
        RecordingLinks links,
        IToolActivity activity,
        [Description("The recording's id.")] string recording)
        => McpToolErrors.Run(async () =>
        {
            var r = await recordings.OwnAsync(recording);
            activity.Target(r.Id, r.Title);
            return new GetRecordingResult(
                r.Id,
                r.Title,
                r.RecordedAt.ToOffset(r.RecordedOffset),
                ListRecordingsTool.Moment(r.RecordedAt, r.RecordedOffset),
                r.DurationMs,
                ListRecordingsTool.Duration(r.DurationMs),
                RecordingLabels.Kind(r.SourceKind),
                r.SourceName,
                r.Words,
                r.Language,
                r.TranscribedAt is { } transcribed ? ListRecordingsTool.Moment(transcribed, r.RecordedOffset) : null,
                ListRecordingsTool.Moment(r.UploadedAt, r.RecordedOffset),
                (await tags.ForAsync([r.Id]))[r.Id].Select(t => t.Name).ToList(),
                links.For(r.Id),
                TranscriptPaging.PageCount(r.DurationMs),
                await speakers.EffectiveAsync(r.Id));
        });
}
