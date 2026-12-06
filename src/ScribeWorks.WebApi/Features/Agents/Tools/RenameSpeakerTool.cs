using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using ScribeWorks.WebApi.Features.Agents.OAuth;
using ScribeWorks.WebApi.Features.Speakers;
using ScribeWorks.WebApi.Features.Speakers.Contracts;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Mcp;

namespace ScribeWorks.WebApi.Features.Agents.Tools;

// rename_speaker: names (or un-names) one of the people found in one of the person's own recordings. Scope rename, which
// RequiredScopeFilter checks before the body runs.
[McpServerToolType]
public sealed class RenameSpeakerTool
{
    public const string NAME = "rename_speaker";

    public const string NO_SPEAKER = "No speaker with that id in this recording.";

    public const string BUSY = "Speakers are being worked out for this recording. Try again in a minute.";

    [McpServerTool(Name = NAME)]
    [RequiresScope(OAuthScopes.RENAME)]
    [Description("Name a speaker in one of the person's own recordings, or give name as null to go back to \"Speaker N\". Use the speaker ids from get_recording or from the lines of get_transcript. This changes the name they see.")]
    public Task<CallToolResult> RenameSpeaker(
        IAgentRecordings recordings,
        IAgentSpeakers speakers,
        ISpeakerNaming naming,
        RecordingLinks links,
        IToolActivity activity,
        [Description("The recording's id.")] string recording,
        [Description("The speaker's id.")] string speaker,
        [Description("The speaker's name, 1 to 100 characters. Null or empty goes back to \"Speaker N\".")] string? name = null)
        => McpToolErrors.Run(async () =>
        {
            // The person's own, not deleted: checked here first, because the speaker service never sees a shared recording (D28).
            var current = await recordings.OwnAsync(recording);
            activity.Target(current.Id, current.Title);
            var before = Guid.TryParse(speaker, out var speakerId)
                ? (await speakers.EffectiveAsync(current.Id)).SingleOrDefault(s => s.Id == speakerId)
                : null;
            if (before == null)
            {
                throw new NotFoundException(NO_SPEAKER);
            }

            await RenameAsync(naming, current.Id, speakerId, Clean(name));
            var after = (await speakers.EffectiveAsync(current.Id)).Single(s => s.Id == speakerId);
            activity.Target(current.Id, $"{current.Title} · {before.Label} → {after.Label}");
            return new RenameSpeakerResult(new ToolRecording(current.Id, current.Title, links.For(current.Id)), after);
        });

    private static string? Clean(string? name)
    {
        var trimmed = name?.Trim();
        if (string.IsNullOrEmpty(trimmed))
        {
            return null;
        }

        return trimmed.Length <= Speaker.NAME_MAX ? trimmed : throw new BadRequestException($"name must be 1 to {Speaker.NAME_MAX} characters, or null.");
    }

    private static async Task RenameAsync(ISpeakerNaming naming, Guid recordingId, Guid speakerId, string? name)
    {
        try
        {
            await naming.RenameAsync(recordingId, speakerId, new RenameSpeakerRequest(name));
        }
        catch (ConflictException busy) when (busy.Message == SpeakerGuard.BUSY)
        {
            throw new ConflictException(BUSY);
        }
    }
}
