using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Speakers.Contracts;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Matching;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Speakers;

public interface IPhoneSpeakers
{
    // 404 for someone else's recording, 409 speakers_busy while a run is queued or running, 400 invalid_request through
    // PhoneSpeakersRules. The phone's lines and numbers are authoritative; names and hand fixes of the earlier speakers carry over (D14) and the phone's names fill speakers with none. Saves, in one transaction.
    Task ReplaceAsync(Guid recordingId, PhoneSpeakersRequest request);

    // The steps of ReplaceAsync that run inside a transaction the caller opened and commits: the recording's speakers fields, the
    // turns, the speakers and each line's number, in saves of the caller's context. The lines must already be saved, and each
    // may carry the speaker ids of the line it replaces (a transcript replaced); lineSpeakers is each line's speaker number.
    Task ApplyInOpenTransactionAsync(Recording recording, PhoneSpeakersInput block, string? phoneName, IReadOnlyList<int?> lineSpeakers);

    // The step of ReplaceAsync that follows the commit: which speaker is the owner.
    Task ApplyOwnerHintAsync(Recording recording, PhoneSpeakersInput block);

    // Create path (C5), before the recording is added to the context: 400 invalid_request through PhoneSpeakersRules, or for a
    // line speaker sent without a block. With a block it adds the Speaker and turn rows and sets the recording's speakers fields
    // and each line's MachineSpeakerId. It saves nothing: the create's own save writes it all.
    Task ApplyOnCreateAsync(CreateRecordingRequest request, Recording recording, IReadOnlyList<RecordingSegment> segments);
}

[RegisterPerRequest(For = typeof(IPhoneSpeakers))]
public class PhoneSpeakers(ISpeakerGuard guard, ISpeakerResults results, AppDbContext db, ILiveEvents live, TimeProvider clock, IOwnerVoiceMatching matching) : IPhoneSpeakers
{
    public const string ENGINE_PREFIX = "phone:";

    public async Task ReplaceAsync(Guid recordingId, PhoneSpeakersRequest request)
    {
        var recording = await guard.FindEditableAsync(recordingId);
        var lines = await db.RecordingSegments.CountAsync(s => s.RecordingId == recordingId);
        PhoneSpeakersRules.Validate(request.Speakers, request.Segments, lines);
        var block = request.Speakers!;

        // One transaction: ApplyAsync and the renumbering use this context, so a failure leaves the recording as it was.
        await using var transaction = await db.Database.BeginTransactionAsync();
        await ApplyInOpenTransactionAsync(recording, block, request.PhoneName, request.Segments!);
        await transaction.CommitAsync();
        await ApplyOwnerHintAsync(recording, block);

        await live.ToPersonAsync(recording.UserId, new RecordingChanged(recording.Id));
    }

    public async Task ApplyInOpenTransactionAsync(Recording recording, PhoneSpeakersInput block, string? phoneName, IReadOnlyList<int?> lineSpeakers)
    {
        var recordingId = recording.Id;
        Stamp(recording, block, phoneName);
        db.RecordingSpeakerTurns.RemoveRange(await db.RecordingSpeakerTurns.Where(t => t.RecordingId == recordingId).ToListAsync());
        db.RecordingSpeakerTurns.AddRange(TurnRows(recordingId, block));

        // ApplyAsync's save writes the recording and the turns with the speakers and lines.
        var turns = block.Turns.Select(t => new SpeakerTurn(t.StartMs, t.EndMs, t.Speaker)).ToList();
        await results.ApplyAsync(recordingId, turns, keepFixes: true, segmentClusters: lineSpeakers);

        await NumberLikeThePhoneAsync(recordingId, lineSpeakers, block);
    }

    public Task ApplyOwnerHintAsync(Recording recording, PhoneSpeakersInput block)
        => matching.ApplyPhoneHintAsync(recording, block.Owner, hasAudio: recording.AudioBlobKey != null);

    public async Task ApplyOnCreateAsync(CreateRecordingRequest request, Recording recording, IReadOnlyList<RecordingSegment> segments)
    {
        var block = request.Speakers;
        var lineSpeakers = request.Segments.Select(s => s.Speaker).ToList();
        if (block is null)
        {
            // A speaker on a line only makes sense with the block that says who the speakers are.
            if (lineSpeakers.Any(s => s != null))
            {
                throw new BadRequestException(PhoneSpeakersRules.INVALID_REQUEST);
            }

            return;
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
        await matching.ApplyPhoneHintAsync(recording, block.Owner, hasAudio: false);
    }

    // ApplyAsync numbers new speakers after the old ones; the phone's number is the speaker's number in both places (D25). Every
    // number 1..Count is cleared first: a row that holds one without being that voice (a removed or merged speaker, or a
    // carried-over speaker that is now another number) moves to a number above every one in use, so Number stays unique. A
    // removed or merged speaker's row can therefore end up with a new number, but it never shows and nothing points at it by
    // number. A carried-over name wins unless the phone gives it to another number; the phone's names fill the rest (D14, D41).
    private async Task NumberLikeThePhoneAsync(Guid recordingId, IReadOnlyList<int?> lineClusters, PhoneSpeakersInput block)
    {
        var speakers = await db.Speakers.Where(s => s.RecordingId == recordingId).ToListAsync();
        var lines = await db.RecordingSegments.Where(s => s.RecordingId == recordingId).ToListAsync();
        var wanted = lines.Where(l => l.MachineSpeakerId != null && lineClusters[l.Index] != null)
            .GroupBy(l => l.MachineSpeakerId!.Value)
            .ToDictionary(g => g.Key, g => lineClusters[g.First().Index]!.Value);

        // A carried-over name stays, unless the phone gives that same name to another number: then the phone says the person is
        // someone else now, and the name goes. The phone's names then fill every speaker still without one (D41).
        var nameOf = block.Names.ToDictionary(n => n.Number, n => n.Name.Trim());
        foreach (var speaker in speakers.Where(s => s.Name != null && wanted.ContainsKey(s.Id)))
        {
            var number = wanted[speaker.Id];
            if (nameOf.Any(n => n.Key != number && string.Equals(n.Value, speaker.Name!.Trim(), StringComparison.OrdinalIgnoreCase)))
            {
                speaker.Name = null;
                if (speaker.VoiceMatch is VoiceMatch.Matched or VoiceMatch.Suggested)
                {
                    ClearMatch(speaker);
                }
            }
        }

        foreach (var speaker in speakers.Where(s => s.Name == null && wanted.TryGetValue(s.Id, out var number) && nameOf.ContainsKey(number)))
        {
            speaker.Name = nameOf[wanted[speaker.Id]];
        }

        // A name the phone gives to a speaker whose name came from a match is a hand rename: the phone's name wins and the match goes (D29).
        foreach (var speaker in speakers.Where(s => s.VoiceMatch == VoiceMatch.Matched && wanted.TryGetValue(s.Id, out var number) && nameOf.ContainsKey(number)
            && !string.Equals(s.Name?.Trim(), nameOf[number], StringComparison.OrdinalIgnoreCase)))
        {
            speaker.Name = nameOf[wanted[speaker.Id]];
            ClearMatch(speaker);
        }

        var next = SpeakerNumbers.Next(speakers);
        var inTheWay = speakers.Where(s => !wanted.ContainsKey(s.Id) && s.Number >= 1 && s.Number <= block.Count).ToList();
        foreach (var speaker in inTheWay)
        {
            speaker.Number = next++;
        }

        // Targets swap among themselves too (1 to 2 and 2 to 1), so those that move go through free numbers first.
        var moving = speakers.Where(s => wanted.TryGetValue(s.Id, out var number) && number != s.Number).ToList();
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

    private static void ClearMatch(Speaker speaker)
    {
        speaker.VoiceMatch = VoiceMatch.None;
        speaker.VoiceScore = null;
        speaker.VoiceModelSha = null;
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
