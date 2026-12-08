using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Speakers.Contracts;
using ScribeWorks.WebApi.Features.Speakers.Data;

namespace ScribeWorks.WebApi.Features.Speakers;

// The state and the words that go with it (K2).
public static class SpeakerStateLabels
{
    // A rough guide: one minute of work for every 16 minutes of audio.
    private const int AUDIO_MINUTES_PER_WORK_MINUTE = 16;

    // The phone's speakers stand without audio: it found them there and the audio may never come (D15).
    public static string StateOf(Recording r) => r.AudioBlobKey == null && r.SpeakersSource != SpeakersSource.Phone
        ? "needs_audio"
        : r.SpeakersState switch
        {
            SpeakersState.Queued => "queued",
            SpeakersState.Running => "running",
            SpeakersState.Done => "done",
            SpeakersState.Failed => "failed",
            _ => "none",
        };

    public static string? StatusOf(Recording r, string state) => state switch
    {
        "needs_audio" => $"This recording's audio stayed on {r.PhoneName ?? "the phone"}. Open it on the phone and choose \"Upload audio for this one\".",
        "queued" => "Waiting for its turn. Names appear when it's done.",
        "running" => RunningOf(r),
        _ => null,
    };

    private const string THIS_PHONE = "this phone";

    public static bool IsPhoneDone(Recording r) => r.SpeakersSource == SpeakersSource.Phone && r.SpeakersState == SpeakersState.Done;

    public static string? SourceTagOf(Recording r) => IsPhoneDone(r) ? "Found on phone" : null;

    // "Found on Pixel 8 with People: Auto. Identify again runs on your server."
    public static string? FooterOf(Recording r)
        => IsPhoneDone(r)
            ? $"Found on {PhoneOf(r)} with People: {PeopleSetOf(r)}. Identify again runs on your server."
            : null;

    // "Auto · found 4" or "3 · found 4".
    public static string? PeopleOf(Recording r, int found)
        => IsPhoneDone(r) ? $"{PeopleSetOf(r)} · found {found}" : null;

    // What the person set, else what was found (D19).
    public static int? PeopleCountOf(Recording r, int found) => IsPhoneDone(r) ? r.SpeakersExpected ?? found : null;

    public static string FoundSuffixOf(Recording r) => r.SpeakersSource == SpeakersSource.Phone ? "on phone" : "on server";

    private static string PeopleSetOf(Recording r) => r.SpeakersExpected?.ToString() ?? "Auto";

    private static string PhoneOf(Recording r) => string.IsNullOrWhiteSpace(r.SpeakersPhoneName) ? THIS_PHONE : r.SpeakersPhoneName;

    public static string? ErrorOf(Recording r)
        => r.SpeakersState == SpeakersState.Failed && !string.IsNullOrWhiteSpace(r.SpeakersError) ? r.SpeakersError : null;

    // "You named 3 speakers and moved 6 lines by hand."; null when nothing was fixed by hand.
    public static string? FixesOf(IReadOnlyList<SpeakerRow> rows, IReadOnlyList<RecordingSegment> segments)
    {
        var named = rows.Count(r => r.Name != null);
        var moved = segments.Count(s => s.HandSpeakerId != null);
        var parts = new List<string>();
        if (named > 0)
        {
            parts.Add($"named {Count(named, "speaker")}");
        }

        if (moved > 0)
        {
            parts.Add($"moved {Count(moved, "line")} by hand");
        }

        return parts.Count == 0 ? null : $"You {string.Join(" and ", parts)}.";
    }

    // "Speakers 8 and 9 talk for under 20 s each. Is one of them someone else?"; null when no one is short.
    public static string? ShortOf(IReadOnlyList<SpeakerRow> rows)
    {
        var shorts = rows.Where(r => r.IsShort).OrderBy(r => r.Number).ToList();
        if (shorts.Count == 0)
        {
            return null;
        }

        if (shorts.Count == 1)
        {
            return $"{shorts[0].Label} talks for under 20 s. Is it someone else?";
        }

        var allUnnamed = shorts.All(r => r.Name == null);
        var names = shorts.Select(r => allUnnamed ? r.Number.ToString() : r.Label).ToList();
        var list = $"{string.Join(", ", names.Take(names.Count - 1))} and {names[^1]}";
        return $"{(allUnnamed ? "Speakers " : string.Empty)}{list} talk for under 20 s each. Is one of them someone else?";
    }

    private static string RunningOf(Recording r)
    {
        var minutes = Math.Max(1, (int)Math.Round(r.DurationMs / 60000.0, MidpointRounding.AwayFromZero));
        var estimate = Math.Max(1, (int)Math.Ceiling(minutes / (double)AUDIO_MINUTES_PER_WORK_MINUTE));
        return $"About {estimate} min for a {minutes} min recording. Names appear when it's done.";
    }

    private static string Count(int count, string noun) => count == 1 ? $"1 {noun}" : $"{count} {noun}s";
}
