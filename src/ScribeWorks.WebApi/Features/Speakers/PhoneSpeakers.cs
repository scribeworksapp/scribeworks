using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Speakers.Contracts;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Speakers;

public interface IPhoneSpeakers
{
    // 404 for someone else's recording, 409 speakers_busy while a run is queued or running, 400 invalid_request through
    // PhoneSpeakersRules. The phone's lines, numbers and names are authoritative; names and hand fixes of the earlier speakers carry over (D14). Saves.
    Task ReplaceAsync(Guid recordingId, PhoneSpeakersRequest request);

    // Create path (C5), before the recording is added to the context: 400 invalid_request through PhoneSpeakersRules, or for a
    // line speaker sent without a block. With a block it adds the Speaker and turn rows and sets the recording's speakers fields
    // and each line's MachineSpeakerId. It saves nothing: the create's own save writes it all.
    Task ApplyOnCreateAsync(CreateRecordingRequest request, Recording recording, IReadOnlyList<RecordingSegment> segments);
}

[RegisterPerRequest(For = typeof(IPhoneSpeakers))]
public class PhoneSpeakers(ISpeakerGuard guard, ISpeakerResults results, AppDbContext db, ILiveEvents live, TimeProvider clock) : IPhoneSpeakers
{
    public const string ENGINE_PREFIX = "phone:";

    public async Task ReplaceAsync(Guid recordingId, PhoneSpeakersRequest request)
    {
        var recording = await guard.FindEditableAsync(recordingId);
        var lines = await db.RecordingSegments.CountAsync(s => s.RecordingId == recordingId);
        PhoneSpeakersRules.Validate(request.Speakers, request.Segments, lines);
        var block = request.Speakers!;

        Stamp(recording, block, request.PhoneName);
        db.RecordingSpeakerTurns.RemoveRange(await db.RecordingSpeakerTurns.Where(t => t.RecordingId == recordingId).ToListAsync());
        db.RecordingSpeakerTurns.AddRange(TurnRows(recordingId, block));

        // ApplyAsync's save writes the recording and the turns with the speakers and lines.
        var turns = block.Turns.Select(t => new SpeakerTurn(t.StartMs, t.EndMs, t.Speaker)).ToList();
        await results.ApplyAsync(recordingId, turns, keepFixes: true, segmentClusters: request.Segments);

        await NumberLikeThePhoneAsync(recordingId, request.Segments!, block.Names);

        await live.ToPersonAsync(recording.UserId, new RecordingChanged(recording.Id));
    }

    public Task ApplyOnCreateAsync(CreateRecordingRequest request, Recording recording, IReadOnlyList<RecordingSegment> segments)
    {
        var block = request.Speakers;
        var lineSpeakers = request.Segments.Select(s => s.Speaker).ToList();
        if (block is null)
        {
            // A speaker on a line only makes sense with the block that says who the speakers are.
            return lineSpeakers.Any(s => s != null) ? throw new BadRequestException(PhoneSpeakersRules.INVALID_REQUEST) : Task.CompletedTask;
        }

        PhoneSpeakersRules.Validate(block, lineSpeakers, segments.Count);
        Stamp(recording, block, request.PhoneName);

        var now = clock.GetUtcNow();
        var names = block.Names.ToDictionary(n => n.Number, n => n.Name.Trim());
        var speakers = lineSpeakers.Where(s => s != null).Select(s => s!.Value).Distinct().Order()
            .ToDictionary(number => number, number => new Speaker
            {
                Id = Guid.NewGuid(),
                RecordingId = recording.Id,
                Number = number,
                Name = names.GetValueOrDefault(number),
                CreatedAt = now,
            });
        db.Speakers.AddRange(speakers.Values);
        foreach (var segment in segments)
        {
            segment.MachineSpeakerId = lineSpeakers[segment.Index] is { } number ? speakers[number].Id : null;
        }

        db.RecordingSpeakerTurns.AddRange(TurnRows(recording.Id, block));
        return Task.CompletedTask;
    }

    // ApplyAsync numbers new speakers after the old ones; the phone's number is the speaker's number in both places (D25). A row
    // that is in the way (a removed or merged one, or a carried-over speaker that now sits at another number) moves out first, to
    // numbers above every one in use, so Number stays unique and a removed speaker's number is still never given out again.
    private async Task NumberLikeThePhoneAsync(Guid recordingId, IReadOnlyList<int?> lineClusters, IReadOnlyList<PhoneSpeakerName> names)
    {
        var speakers = await db.Speakers.Where(s => s.RecordingId == recordingId).ToListAsync();
        var lines = await db.RecordingSegments.Where(s => s.RecordingId == recordingId).ToListAsync();
        var wanted = lines.Where(l => l.MachineSpeakerId != null && lineClusters[l.Index] != null)
            .GroupBy(l => l.MachineSpeakerId!.Value)
            .ToDictionary(g => g.Key, g => lineClusters[g.First().Index]!.Value);
        var targets = wanted.Values.ToHashSet();

        // The phone's names are its own record of who is who, so they win over a name carried across by overlap.
        var nameOf = names.ToDictionary(n => n.Number, n => n.Name.Trim());
        foreach (var speaker in speakers.Where(s => wanted.TryGetValue(s.Id, out var number) && nameOf.ContainsKey(number)))
        {
            speaker.Name = nameOf[wanted[speaker.Id]];
        }

        var inTheWay = speakers.Where(s => !wanted.ContainsKey(s.Id) && targets.Contains(s.Number)).ToList();
        var next = SpeakerNumbers.Next(speakers);
        foreach (var speaker in inTheWay)
        {
            speaker.Number = next++;
        }

        // Targets swap among themselves too (1 to 2 and 2 to 1), so those that move go through free numbers first.
        var moving = speakers.Where(s => wanted.TryGetValue(s.Id, out var number) && number != s.Number).ToList();
        if (inTheWay.Count + moving.Count == 0)
        {
            await db.SaveChangesAsync();
            return;
        }

        foreach (var speaker in moving)
        {
            speaker.Number = next++;
        }

        await db.SaveChangesAsync();
        foreach (var speaker in moving)
        {
            speaker.Number = wanted[speaker.Id];
        }

        await db.SaveChangesAsync();
    }

    private void Stamp(Recording recording, PhoneSpeakersInput block, string? phoneName)
    {
        recording.SpeakersState = SpeakersState.Done;
        recording.SpeakersProgress = 100;
        recording.SpeakersError = null;
        recording.SpeakersEngine = ENGINE_PREFIX + block.Engine;
        recording.SpeakersSource = SpeakersSource.Phone;
        recording.SpeakersExpected = block.Expected;
        recording.SpeakersPhoneName = phoneName;
        recording.SpeakersFoundAt = clock.GetUtcNow();
    }

    private static List<RecordingSpeakerTurn> TurnRows(Guid recordingId, PhoneSpeakersInput block)
        => block.Turns.Select((t, index) => new RecordingSpeakerTurn { RecordingId = recordingId, Index = index, StartMs = t.StartMs, EndMs = t.EndMs, Number = t.Speaker }).ToList();
}
