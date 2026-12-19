using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Shared;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Matching;

// Names the recording owner's own voice among a recording's speakers, and, with shared matching on, the voices of colleagues who
// signed for it. Nobody else's print is ever compared.
public interface IOwnerVoiceMatching
{
    // True when the switch is on and the owner has a usable profile, or when there are colleagues' prints to compare. The speaker job asks before it finds speakers and passes the answer on.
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
    ISharedVoiceReader shared,
    VoiceCheckQueue checks,
    ILogger<OwnerVoiceMatching> logger) : IOwnerVoiceMatching
{
    public async Task<bool> WantsVoicesAsync(Guid recordingId)
    {
        var userId = await db.Recordings.AsNoTracking().Where(r => r.Id == recordingId).Select(r => (Guid?)r.UserId).SingleOrDefaultAsync();
        return userId is { } owner && ((await OwnerAsync(owner)).Profile != null || (await ColleaguesAsync(recordingId, owner)).Count > 0);
    }

    public async Task ApplyAsync(Guid recordingId, IReadOnlyDictionary<int, int> numberOfCluster, IReadOnlyDictionary<int, ClusterVoice> voices)
    {
        // The prints are read here, inside the job's transaction, so someone who stopped a moment ago isn't matched.
        var userId = await db.Recordings.AsNoTracking().Where(r => r.Id == recordingId).Select(r => r.UserId).SingleAsync();
        var owner = await OwnerAsync(userId);
        var colleagues = await ColleaguesAsync(recordingId, userId);
        var live = Live(await SpeakersOfAsync(recordingId));
        var byNumber = OfLive(ByNumber(numberOfCluster, voices), live);
        var matchable = colleagues.Select(c => c.UserId).ToHashSet();
        var decision = SharedMatcher.Decide(byNumber, owner.Profile?.Print, colleagues, ChangeableNumbers(live, matchable));
        MatchApplier.ApplyColleagues(live, decision.Colleagues, matchable, colleagues.FirstOrDefault()?.ModelSha);
        ApplyOwner(live, owner, decision.Owner);
        await db.SaveChangesAsync();
    }

    public async Task ApplyPhoneHintAsync(Recording recording, PhoneOwnerHint? hint, bool hasAudio)
    {
        // A colleague's match is never changed by a hint (C5 rule 6).
        var live = Live(await SpeakersOfAsync(recording.Id)).Where(s => s.VoiceUserId == null).ToList();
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
            if (hasAudio && recording.AudioBlobKey != null && (await ColleaguesAsync(recording.Id, recording.UserId)).Count > 0)
            {
                checks.Enqueue(recording.Id);
            }
        }
    }

    public async Task AudioArrivedAsync(Guid recordingId)
    {
        var recording = await db.Recordings.AsNoTracking().Where(r => r.Id == recordingId).Select(r => new { r.UserId, r.SpeakersSource }).SingleOrDefaultAsync();
        if (recording?.SpeakersSource != SpeakersSource.Phone || !await SwitchIsOnAsync())
        {
            return;
        }

        if (await HintOfAsync(recordingId) != null || (await ColleaguesAsync(recordingId, recording.UserId)).Count > 0)
        {
            checks.Enqueue(recordingId);
        }
    }

    // The queued check (VoiceCheckWorker): reads every live speaker's voice once, then names the colleagues who fit and, when a
    // speaker still holds the phone's hint, checks the hint. Speakers that were replaced, merged, renamed or removed while it
    // read are left alone. Returns the owner's id when it changed something, so they can be told.
    public async Task<Guid?> CheckAudioAsync(Guid recordingId, CancellationToken ct)
    {
        var recording = await db.Recordings.AsNoTracking().SingleOrDefaultAsync(r => r.Id == recordingId && r.DeletedAt == null, ct);
        if (recording is not { AudioBlobKey: not null, SpeakersSource: SpeakersSource.Phone })
        {
            return null;
        }

        // A replace may have matched the owner from the audio already; with colleagues to compare that is checked again (C5 rule 3).
        var compared = (await ColleaguesAsync(recordingId, recording.UserId, ct)).Count > 0;
        var hint = await HintOfAsync(recordingId) ?? (compared ? await MatchedOwnerOfAsync(recordingId) : null);
        if (hint == null && !compared)
        {
            return null;
        }

        var allBefore = await SpeakersOfAsync(recordingId);
        var before = Live(allBefore);
        var turnsBefore = await TurnsOfAsync(recordingId, ct);
        if (before.Count == 0)
        {
            return null;
        }

        IReadOnlyDictionary<int, ClusterVoice> voices;
        try
        {
            voices = await voiceReader.VoicesAsync(recording.AudioBlobKey, await TurnsByNumberAsync(recordingId, before, ct), ct);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            LogReaderFailed(e.GetType().Name, recordingId);
            return null;
        }

        var seen = before.ToDictionary(s => s.Id, s => Fingerprint(s, allBefore));

        // The reader took a while: read everything again, and leave alone what the person or a replace changed meanwhile.
        db.ChangeTracker.Clear();
        var all = await SpeakersOfAsync(recordingId);
        var live = Live(all);
        if (await TurnsOfAsync(recordingId, ct) != turnsBefore)
        {
            return null;
        }

        // Speakers that are no longer live take no part, but one that is live and was changed still counts in the scores.
        voices = OfLive(voices, live);
        var unchanged = live.Where(s => seen.TryGetValue(s.Id, out var was) && was == Fingerprint(s, all)).ToList();
        var owner = await OwnerAsync(recording.UserId);
        var colleagues = await ColleaguesAsync(recordingId, recording.UserId, ct);
        var matchable = colleagues.Select(c => c.UserId).ToHashSet();
        var decision = SharedMatcher.Decide(voices, owner.Profile?.Print, colleagues, ChangeableNumbers(unchanged, matchable));
        var changeBefore = unchanged.ToDictionary(s => s.Id, s => Fingerprint(s, all));

        MatchApplier.ApplyColleagues(unchanged, decision.Colleagues, matchable, colleagues.FirstOrDefault()?.ModelSha);
        if (hint != null && unchanged.Any(s => s.Number == hint.Number && s.VoiceUserId == null) && (hint.Kind == VoiceMatch.Suggested || CanJudge(hint, voices, owner)))
        {
            ApplyOwner(unchanged, owner, HintedDecision(hint, voices, owner, decision));
        }

        if (unchanged.All(s => changeBefore[s.Id] == Fingerprint(s, all)))
        {
            return null;
        }

        await db.SaveChangesAsync(ct);
        return recording.UserId;
    }

    // The server's decision about the speaker the phone hinted: Matched when the server picks it as Matched, else Suggested with
    // the server's score for it; nothing when a colleague won it. With no usable profile the hint goes.
    private static OwnerDecision HintedDecision(
        StoredHint hint, IReadOnlyDictionary<int, ClusterVoice> voices, OwnerInfo owner, SharedDecision decision)
    {
        var none = new OwnerDecision(null, VoiceMatch.None, null);
        if (owner.Profile == null || hint.ModelSha != owner.Profile.ModelSha || decision.Colleagues.Any(c => c.Number == hint.Number))
        {
            return none;
        }

        if (!voices.TryGetValue(hint.Number, out var voice) || OwnerMatcher.ScoreOf(voice.Print, owner.Profile.Print) is not { } score)
        {
            return new OwnerDecision(hint.Number, VoiceMatch.Suggested, hint.Score);
        }

        var matched = decision.Owner.Kind == VoiceMatch.Matched && decision.Owner.Number == hint.Number;
        return new OwnerDecision(hint.Number, matched ? VoiceMatch.Matched : VoiceMatch.Suggested, score);
    }

    // True when the server heard the speaker and has the print it was matched with. Without both, an earlier Matched owner stays.
    private static bool CanJudge(StoredHint hint, IReadOnlyDictionary<int, ClusterVoice> voices, OwnerInfo owner)
        => owner.Profile?.ModelSha == hint.ModelSha && voices.TryGetValue(hint.Number, out var voice) && OwnerMatcher.ScoreOf(voice.Print, owner.Profile.Print) != null;

    // The owner's own match, on the speakers no colleague holds.
    private static void ApplyOwner(IReadOnlyCollection<Speaker> live, OwnerInfo owner, OwnerDecision decision)
    {
        MatchApplier.Target? target = decision is { Number: { } number, Score: { } score, Kind: not VoiceMatch.None }
            ? new MatchApplier.Target(number, decision.Kind, score)
            : null;
        MatchApplier.Apply(live.Where(s => s.VoiceUserId == null).ToList(), target, owner.Name, owner.Profile?.ModelSha);
    }

    private static HashSet<int> ChangeableNumbers(IEnumerable<Speaker> live, IReadOnlySet<Guid> matchable)
        => live.Where(s => MatchApplier.MayBeTaken(s, matchable)).Select(s => s.Number).ToHashSet();

    // A speaker as the check saw it, with the speakers merged into it: a merge changes the target's turns, not its row.
    private static string Fingerprint(Speaker s, IEnumerable<Speaker> all)
        => $"{s.Id}|{s.Number}|{s.Name}|{s.VoiceMatch}|{s.VoiceScore}|{s.VoiceModelSha}|{s.VoiceUserId}|{string.Join(',', all.Where(m => m.MergedIntoId == s.Id).Select(m => m.Id).Order())}";

    private static Dictionary<int, ClusterVoice> OfLive(IReadOnlyDictionary<int, ClusterVoice> voices, IEnumerable<Speaker> live)
    {
        var numbers = live.Select(s => s.Number).ToHashSet();
        return voices.Where(v => numbers.Contains(v.Key)).ToDictionary(v => v.Key, v => v.Value);
    }

    private async Task<string> TurnsOfAsync(Guid recordingId, CancellationToken ct)
    {
        var turns = await db.RecordingSpeakerTurns.AsNoTracking().Where(t => t.RecordingId == recordingId).ToListAsync(ct);
        return string.Join(';', turns.OrderBy(t => t.StartMs).ThenBy(t => t.Number).Select(t => $"{t.Number}:{t.StartMs}:{t.EndMs}"));
    }

    // The people whose prints a recording is compared with, on the model the voices are made with.
    private async Task<IReadOnlyList<SharedPrint>> ColleaguesAsync(Guid recordingId, Guid ownerId, CancellationToken ct = default)
        => (await shared.PrintsForAsync(recordingId, ownerId, ct)).Where(p => p.ModelSha == embedder.ModelSha).ToList();

    // The phone's hint, as it was stored: the first live speaker that is Suggested with a model sha.
    private Task<StoredHint?> HintOfAsync(Guid recordingId) => OwnersSpeakerAsync(recordingId, VoiceMatch.Suggested);

    private Task<StoredHint?> MatchedOwnerOfAsync(Guid recordingId) => OwnersSpeakerAsync(recordingId, VoiceMatch.Matched);

    private async Task<StoredHint?> OwnersSpeakerAsync(Guid recordingId, VoiceMatch kind)
    {
        var speaker = (await db.Speakers.AsNoTracking()
            .Where(s => s.RecordingId == recordingId && s.MergedIntoId == null && s.RemovedAt == null && s.VoiceMatch == kind && s.VoiceUserId == null && s.VoiceModelSha != null)
            .ToListAsync()).MinBy(s => s.Number);
        return speaker is null ? null : new StoredHint(speaker.Number, kind, speaker.VoiceScore ?? 0, speaker.VoiceModelSha!);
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

    private sealed record StoredHint(int Number, VoiceMatch Kind, double Score, string ModelSha);

    private sealed record OwnerProfile(string ModelSha, float[] Print);

    private sealed record OwnerInfo(string Name, OwnerProfile? Profile);

    [LoggerMessage(Level = LogLevel.Warning, Message = "The voices of recording {RecordingId} could not be read ({ErrorType}); the phone's suggestion stays")]
    private partial void LogReaderFailed(string errorType, Guid recordingId);
}
