using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Speakers.Data;

namespace ScribeWorks.WebApi.Features.Agents.Tools;

// The tools' view of who said what. Callers have already proved the recording is the agent person's own (IAgentRecordings), so
// this only reads speakers of recordings it is handed.
public interface IAgentSpeakers
{
    // The recording's effective speakers (not merged, not removed), in number order. Empty when it has none.
    Task<IReadOnlyList<ToolSpeaker>> EffectiveAsync(Guid recordingId);

    // Who each of the recording's lines belongs to, by the line's own speaker (hand beats machine, merges followed).
    Task<SpeakerLookup> LookupAsync(Guid recordingId);
}

// A recording's speakers, ready to name the lines of one read.
public sealed class SpeakerLookup(IReadOnlyDictionary<Guid, Speaker> speakers)
{
    public ToolSpeaker? Of(RecordingSegment segment)
        => EffectiveSpeakers.Resolve(segment.HandSpeakerId ?? segment.MachineSpeakerId, speakers) is { } id ? AgentSpeakers.Show(speakers[id]) : null;
}

[RegisterPerRequest(For = typeof(IAgentSpeakers))]
public sealed class AgentSpeakers(AppDbContext db) : IAgentSpeakers
{
    public async Task<IReadOnlyList<ToolSpeaker>> EffectiveAsync(Guid recordingId)
        => (await db.Speakers.AsNoTracking()
                .Where(s => s.RecordingId == recordingId && s.MergedIntoId == null && s.RemovedAt == null)
                .OrderBy(s => s.Number).ToListAsync())
            .Select(Show).ToList();

    public async Task<SpeakerLookup> LookupAsync(Guid recordingId)
        => new(await db.Speakers.AsNoTracking().Where(s => s.RecordingId == recordingId).ToDictionaryAsync(s => s.Id));

    public static ToolSpeaker Show(Speaker speaker) => new(speaker.Id, SpeakerLabel.Of(speaker), !string.IsNullOrWhiteSpace(speaker.Name));
}
