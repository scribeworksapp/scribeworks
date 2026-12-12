using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Tests.Recordings;
using ScribeWorks.WebApi.Tests.Speakers.Kit;

namespace ScribeWorks.WebApi.Tests.Speakers;

// The test kit for speakers: arrange and read speaker state straight in the database. It is the only database access tests
// for speakers may use. Everything else goes through the API. Speakers are named by their number in the recording.
public abstract class SpeakersFixture : RecordingsFixture
{
    // Gives the recording speakers with these numbers and names, labels each listed line (by segment index) as theirs, and sets
    // the state to Done.
    protected Task SeedSpeakersAsync(Guid recordingId, params (int number, string? name, int[] segmentIndexes)[] speakers)
        => ChangeAsync(async db =>
        {
            var recording = await db.Recordings.SingleAsync(r => r.Id == recordingId);
            var segments = await db.RecordingSegments.Where(s => s.RecordingId == recordingId).ToListAsync();
            foreach (var (number, name, segmentIndexes) in speakers)
            {
                var speaker = new Speaker { Id = Guid.NewGuid(), RecordingId = recordingId, Number = number, Name = name, CreatedAt = Clock.GetUtcNow() };
                db.Speakers.Add(speaker);
                foreach (var segment in segments.Where(s => segmentIndexes.Contains(s.Index)))
                {
                    segment.MachineSpeakerId = speaker.Id;
                }
            }

            recording.SpeakersState = SpeakersState.Done;
            recording.SpeakersProgress = 100;
            recording.SpeakersFoundAt = Clock.GetUtcNow();
        });

    protected async Task<SpeakersRead> ReadSpeakersAsync(Guid recordingId)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var recording = await db.Recordings.AsNoTracking().SingleAsync(r => r.Id == recordingId);
        var speakers = await db.Speakers.AsNoTracking().Where(s => s.RecordingId == recordingId).OrderBy(s => s.Number).ToListAsync();
        var segments = await db.RecordingSegments.AsNoTracking().Where(s => s.RecordingId == recordingId).OrderBy(s => s.Index).ToListAsync();
        var byId = speakers.ToDictionary(s => s.Id);
        int? NumberOf(Guid? id) => id is { } key ? byId[key].Number : null;
        return new SpeakersRead(
            recording.SpeakersState,
            recording.SpeakersProgress,
            recording.SpeakersError,
            recording.SpeakersFoundAt,
            recording.SpeakersEngine,
            recording.SpeakersExpected,
            recording.SpeakersKeepFixes,
            speakers.Select(s => new SpeakerRead(s.Id, s.Number, s.Name, s.MergedIntoId, s.RemovedAt)).ToList(),
            segments.Select(s =>
            {
                var effective = EffectiveSpeakers.Of(s, byId);
                return new SegmentSpeakersRead(
                    s.Index, s.MachineSpeakerId, NumberOf(s.MachineSpeakerId), s.HandSpeakerId, NumberOf(s.HandSpeakerId), effective, NumberOf(effective));
            }).ToList());
    }

    protected Task SetStateAsync(Guid recordingId, SpeakersState state, int progress = 0, string? error = null)
        => ChangeAsync(async db =>
        {
            var recording = await db.Recordings.SingleAsync(r => r.Id == recordingId);
            recording.SpeakersState = state;
            recording.SpeakersProgress = progress;
            recording.SpeakersError = error;
        });

    // Marks the line as moved by hand to this speaker.
    protected Task SetHandSpeakerAsync(Guid recordingId, int segmentIndex, int number)
        => ChangeAsync(async db =>
        {
            var speaker = await SpeakerAsync(db, recordingId, number);
            var segment = await db.RecordingSegments.SingleAsync(s => s.RecordingId == recordingId && s.Index == segmentIndex);
            segment.HandSpeakerId = speaker.Id;
        });

    protected Task SetLineLanguageAsync(Guid recordingId, int segmentIndex, string language)
        => ChangeAsync(async db => (await db.RecordingSegments.SingleAsync(s => s.RecordingId == recordingId && s.Index == segmentIndex)).Language = language);

    protected Task SetMergedAsync(Guid recordingId, int fromNumber, int intoNumber)
        => ChangeAsync(async db =>
        {
            var from = await SpeakerAsync(db, recordingId, fromNumber);
            var into = await SpeakerAsync(db, recordingId, intoNumber);
            from.MergedIntoId = into.Id;
        });

    protected Task SetRemovedAsync(Guid recordingId, int number)
        => ChangeAsync(async db =>
        {
            var speaker = await SpeakerAsync(db, recordingId, number);
            speaker.RemovedAt = Clock.GetUtcNow();
        });

    private static Task<Speaker> SpeakerAsync(AppDbContext db, Guid recordingId, int number)
        => db.Speakers.SingleAsync(s => s.RecordingId == recordingId && s.Number == number);

    private async Task ChangeAsync(Func<AppDbContext, Task> change)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await change(db);
        await db.SaveChangesAsync();
    }
}
