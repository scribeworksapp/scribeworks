using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Matching;

// Names the recording owner's own voice among a recording's speakers, and nobody else's: only the owner's profile is ever compared.
public interface IOwnerVoiceMatching
{
    // True when the switch is on and the owner has a usable profile. The speaker job asks before it finds speakers and passes the answer on.
    Task<bool> WantsVoicesAsync(Guid recordingId);

    // Called by the speaker job after it saved the speakers and the stored turns, from the same scope and inside the same
    // transaction, before it commits. numberOfCluster is the cluster to speaker Number map; voices is keyed by cluster.
    Task ApplyAsync(Guid recordingId, IReadOnlyDictionary<int, int> numberOfCluster, IReadOnlyDictionary<int, ClusterVoice> voices);

    // Called on both phone paths once the speakers are in the context. It reads the speakers from this scope's context (unsaved
    // rows included) and changes only voice columns and a name a match gave.
    Task ApplyPhoneHintAsync(Recording recording, PhoneOwnerHint? hint, bool hasAudio);

    // Called when a recording's audio has been stored, after the speaker job was queued, so a phone's hint can be checked against it.
    Task AudioArrivedAsync(Guid recordingId);
}

[RegisterPerRequest(For = typeof(IOwnerVoiceMatching))]
public sealed partial class OwnerVoiceMatching(
    AppDbContext db,
    VoicePrints prints,
    IVoiceEmbedder embedder,
    ISpeakerVoiceReader voiceReader,
    VoiceCheckQueue checks,
    ILogger<OwnerVoiceMatching> logger) : IOwnerVoiceMatching
{
    public async Task<bool> WantsVoicesAsync(Guid recordingId)
    {
        var userId = await db.Recordings.AsNoTracking().Where(r => r.Id == recordingId).Select(r => (Guid?)r.UserId).SingleOrDefaultAsync();
        return userId is { } owner && (await OwnerAsync(owner)).Profile != null;
    }

    public async Task ApplyAsync(Guid recordingId, IReadOnlyDictionary<int, int> numberOfCluster, IReadOnlyDictionary<int, ClusterVoice> voices)
    {
        var userId = await db.Recordings.AsNoTracking().Where(r => r.Id == recordingId).Select(r => r.UserId).SingleAsync();
        var owner = await OwnerAsync(userId);
        var live = Live(await SpeakersOfAsync(recordingId));
        MatchApplier.Target? target = null;
        if (owner.Profile != null)
        {
            var decision = OwnerMatcher.Decide(ByNumber(numberOfCluster, voices), owner.Profile.Print);
            if (decision is { Number: { } number, Score: { } score, Kind: not VoiceMatch.None })
            {
                target = new MatchApplier.Target(number, decision.Kind, score);
            }
        }

        MatchApplier.Apply(live, target, owner.Name, owner.Profile?.ModelSha);
        await db.SaveChangesAsync();
    }

    public async Task ApplyPhoneHintAsync(Recording recording, PhoneOwnerHint? hint, bool hasAudio)
    {
        var live = Live(await SpeakersOfAsync(recording.Id));
        var owner = await OwnerAsync(recording.UserId);
        // On the create path the recording isn't in the database yet: the create's own save writes the speakers.
        var saved = db.Entry(recording).State is EntityState.Unchanged or EntityState.Modified;
        MatchApplier.Target? target = null;
        if (hint != null && owner.Profile != null && hint.ModelSha == owner.Profile.ModelSha && live.Any(s => s.Number == hint.Number))
        {
            target = new MatchApplier.Target(hint.Number, VoiceMatch.Suggested, hint.Score);
            if (hasAudio && saved && recording.AudioBlobKey != null)
            {
                target = await CheckAgainstAudioAsync(recording, owner.Profile, live, target);
            }
        }

        MatchApplier.Apply(live, target, owner.Name, owner.Profile?.ModelSha);
        if (saved)
        {
            await db.SaveChangesAsync();
        }
    }

    public async Task AudioArrivedAsync(Guid recordingId)
    {
        var source = await db.Recordings.AsNoTracking().Where(r => r.Id == recordingId).Select(r => (SpeakersSource?)r.SpeakersSource).SingleOrDefaultAsync();
        if (source != SpeakersSource.Phone || !await SwitchIsOnAsync() || await HintOfAsync(recordingId) == null)
        {
            return;
        }

        checks.Enqueue(recordingId);
    }

    // The queued check (VoiceCheckWorker). Does nothing unless a live speaker still holds the phone's hint; otherwise runs the
    // replace path's re-check on it and saves. Returns the owner's id when it saved, so they can be told.
    public async Task<Guid?> CheckHintAgainstAudioAsync(Guid recordingId, CancellationToken ct)
    {
        var recording = await db.Recordings.AsNoTracking().SingleOrDefaultAsync(r => r.Id == recordingId && r.DeletedAt == null, ct);
        if (recording is not { AudioBlobKey: not null, SpeakersSource: SpeakersSource.Phone } || await HintOfAsync(recordingId) is not { } hint)
        {
            return null;
        }

        var owner = await OwnerAsync(recording.UserId);
        var live = Live(await SpeakersOfAsync(recordingId));
        MatchApplier.Target? target = null;
        if (owner.Profile != null && hint.ModelSha == owner.Profile.ModelSha)
        {
            var phones = new MatchApplier.Target(hint.Number, VoiceMatch.Suggested, hint.Score);
            target = await CheckAgainstAudioAsync(recording, owner.Profile, live, phones, ct);
        }

        // The reader took a while: look at the speakers again, and leave them alone if the person changed this one meanwhile.
        db.ChangeTracker.Clear();
        live = Live(await SpeakersOfAsync(recordingId));
        if (!live.Any(s => s.Number == hint.Number && s.VoiceMatch == VoiceMatch.Suggested && s.VoiceModelSha == hint.ModelSha))
        {
            return null;
        }

        MatchApplier.Apply(live, target, owner.Name, owner.Profile?.ModelSha);
        await db.SaveChangesAsync(ct);
        return recording.UserId;
    }

    // The phone's hint, as it was stored: the first live speaker that is Suggested with a model sha.
    private async Task<StoredHint?> HintOfAsync(Guid recordingId)
    {
        var speaker = (await db.Speakers.AsNoTracking()
            .Where(s => s.RecordingId == recordingId && s.MergedIntoId == null && s.RemovedAt == null && s.VoiceMatch == VoiceMatch.Suggested && s.VoiceModelSha != null)
            .ToListAsync()).MinBy(s => s.Number);
        return speaker is null ? null : new StoredHint(speaker.Number, speaker.VoiceScore ?? 0, speaker.VoiceModelSha!);
    }

    // The replace path's re-check: the server's own decision on the stored turns' voices. Matched when it picks the hinted
    // speaker as Matched, else Suggested with the server's score for that speaker. A reader that fails or finds no voice for
    // the speaker leaves the phone's suggestion as it is.
    private async Task<MatchApplier.Target> CheckAgainstAudioAsync(
        Recording recording, OwnerProfile profile, IReadOnlyList<Speaker> live, MatchApplier.Target phones, CancellationToken ct = default)
    {
        IReadOnlyDictionary<int, ClusterVoice> voices;
        try
        {
            voices = await voiceReader.VoicesAsync(recording.AudioBlobKey!, await TurnsByNumberAsync(recording.Id, live, ct), ct);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            LogReaderFailed(e.GetType().Name, recording.Id);
            return phones;
        }

        if (!voices.TryGetValue(phones.Number, out var voice) || OwnerMatcher.ScoreOf(voice.Print, profile.Print) is not { } score)
        {
            return phones;
        }

        var decision = OwnerMatcher.Decide(voices, profile.Print);
        var matched = decision.Kind == VoiceMatch.Matched && decision.Number == phones.Number;
        return new MatchApplier.Target(phones.Number, matched ? VoiceMatch.Matched : VoiceMatch.Suggested, score);
    }

    private async Task<IReadOnlyDictionary<int, IReadOnlyList<SpeakerTurn>>> TurnsByNumberAsync(Guid recordingId, IReadOnlyList<Speaker> live, CancellationToken ct)
    {
        var numbers = live.Select(s => s.Number).ToHashSet();
        var turns = await db.RecordingSpeakerTurns.AsNoTracking().Where(t => t.RecordingId == recordingId).ToListAsync(ct);
        return turns
            .Where(t => numbers.Contains(t.Number))
            .OrderBy(t => t.StartMs)
            .GroupBy(t => t.Number)
            .ToDictionary(g => g.Key, g => (IReadOnlyList<SpeakerTurn>)g.Select(t => new SpeakerTurn((int)t.StartMs, (int)t.EndMs, g.Key)).ToList());
    }

    // The voices keyed by cluster, re-keyed by speaker Number. Two clusters on one Number keep the one with more speech.
    private static Dictionary<int, ClusterVoice> ByNumber(IReadOnlyDictionary<int, int> numberOfCluster, IReadOnlyDictionary<int, ClusterVoice> voices)
        => voices
            .Where(v => numberOfCluster.ContainsKey(v.Key))
            .GroupBy(v => numberOfCluster[v.Key])
            .ToDictionary(g => g.Key, g => g.MaxBy(v => v.Value.SpeechMs).Value);

    // Tracked rows, and any rows still waiting to be saved in this scope's context (the create path).
    private async Task<List<Speaker>> SpeakersOfAsync(Guid recordingId)
    {
        var saved = await db.Speakers.Where(s => s.RecordingId == recordingId).ToListAsync();
        var waiting = db.Speakers.Local.Where(s => s.RecordingId == recordingId && !saved.Contains(s));
        return [.. saved, .. waiting];
    }

    private static List<Speaker> Live(IEnumerable<Speaker> speakers) => speakers.Where(s => s.MergedIntoId == null && s.RemovedAt == null).OrderBy(s => s.Number).ToList();

    private async Task<bool> SwitchIsOnAsync()
        => await db.ServerSettings.AsNoTracking().Where(s => s.Id == ServerSettings.ROW_ID).Select(s => s.VoiceProfilesEnabled).SingleAsync();

    // The owner's name, and their profile when it is usable: the switch is on and VoiceProfileRules says ready. Only this
    // person's own row is ever read. A print that can't be read is an unusable profile, never an error (D36).
    private async Task<OwnerInfo> OwnerAsync(Guid userId)
    {
        var name = await db.Users.AsNoTracking().Where(u => u.Id == userId).Select(u => u.Name).SingleOrDefaultAsync() ?? string.Empty;
        var settings = await db.ServerSettings.AsNoTracking().SingleAsync(s => s.Id == ServerSettings.ROW_ID);
        if (!settings.VoiceProfilesEnabled)
        {
            return new OwnerInfo(name, null);
        }

        var profile = await db.VoiceProfiles.AsNoTracking().SingleOrDefaultAsync(p => p.UserId == userId);
        if (profile is null)
        {
            return new OwnerInfo(name, null);
        }

        var consentPolicyUrl = await db.VoiceEvents.AsNoTracking().Where(e => e.Id == profile.ConsentId).Select(e => e.PolicyUrl).SingleOrDefaultAsync();
        var print = prints.TryUnprotect(profile.Print);
        var state = VoiceProfileRules.StateOf(profile, consentPolicyUrl, settings.VoicePolicyUrl, VoiceConsentText.Version, embedder.ModelSha, print != null);
        return new OwnerInfo(name, VoiceProfileRules.IsUsable(state) && print != null ? new OwnerProfile(profile.ModelSha, print) : null);
    }

    private sealed record StoredHint(int Number, double Score, string ModelSha);

    private sealed record OwnerProfile(string ModelSha, float[] Print);

    private sealed record OwnerInfo(string Name, OwnerProfile? Profile);

    [LoggerMessage(Level = LogLevel.Warning, Message = "The voices of recording {RecordingId} could not be read ({ErrorType}); the phone's suggestion stays")]
    private partial void LogReaderFailed(string errorType, Guid recordingId);
}
