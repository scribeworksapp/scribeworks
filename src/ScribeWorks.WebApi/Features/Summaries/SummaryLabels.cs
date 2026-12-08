using System.Globalization;
using ScribeWorks.WebApi.Features.Summaries.Data;

namespace ScribeWorks.WebApi.Features.Summaries;

// The words the card, the list pill and History use (S9-S22, W11). Times use the offset the phone recorded in, as the rest of the recordings feature does.
public static class SummaryLabels
{
    public const int POLL_MS = 3000;

    // D16: the provider is down and the job tries again every 5 minutes.
    public const string WAITING_FOR_MODEL = "Waiting for the AI model";

    // Under this many words a transcript is not summarised automatically (S15).
    public const int TOO_SHORT_WORDS = Engine.SpeechLength.MIN_WORDS;

    private static readonly CultureInfo Culture = CultureInfo.InvariantCulture;

    public static string Moment(DateTimeOffset moment, TimeSpan offset) => moment.ToOffset(offset).ToString("d MMM HH:mm", Culture);

    public static string StateName(SummaryState state) => state switch
    {
        SummaryState.Queued => SummaryStates.Queued,
        SummaryState.Detecting => SummaryStates.Detecting,
        SummaryState.Summarising => SummaryStates.Summarising,
        SummaryState.Combining => SummaryStates.Combining,
        SummaryState.Waiting => SummaryStates.Waiting,
        SummaryState.Failed => SummaryStates.Failed,
        _ => SummaryStates.Ready,
    };

    public static bool IsRunning(SummaryState state) => state is SummaryState.Queued or SummaryState.Detecting or SummaryState.Summarising or SummaryState.Combining or SummaryState.Waiting;

    // "Summarising part 3 of 5" only when there is more than one part; a single part is just "Summarising".
    public static string StateLabel(SummaryState state, int partsDone, int partsTotal) => state switch
    {
        SummaryState.Queued => "Queued",
        SummaryState.Detecting => "Detecting the type",
        SummaryState.Summarising => partsTotal > 1 ? $"Summarising part {Math.Min(partsDone + 1, partsTotal)} of {partsTotal}" : "Summarising",
        SummaryState.Combining => partsTotal > 1 ? $"Combining {partsTotal} parts" : "Combining",
        SummaryState.Waiting => WAITING_FOR_MODEL,
        SummaryState.Failed => "Summary failed",
        _ => "Ready",
    };

    public static string? QueuedDetail(int? position)
    {
        if (position is not > 1)
        {
            return "Next in line.";
        }
        var others = position.Value - 1;
        return $"Waiting for {others} other {(others == 1 ? "summary" : "summaries")} to finish.";
    }

    public static string StartedAgo(DateTimeOffset? startedAt, DateTimeOffset now)
    {
        var elapsed = startedAt == null ? TimeSpan.Zero : now - startedAt.Value;
        if (elapsed < TimeSpan.FromMinutes(1))
        {
            return "Started just now";
        }
        return elapsed < TimeSpan.FromHours(1) ? $"Started {(int)elapsed.TotalMinutes} min ago" : $"Started {(int)elapsed.TotalHours} h ago";
    }

    public static string TemplateLabel(string name, bool detected, bool notSure)
    {
        if (notSure)
        {
            return $"{name} · not sure";
        }
        return detected ? $"{name} · detected" : name;
    }

    public static string PartsLabel(int parts) => parts <= 1 ? "1 (fits in one)" : parts.ToString(Culture);

    public static string SampleRead(long fromMs, long toMs, long durationMs)
    {
        var range = SampleRange(fromMs, toMs);
        if (durationMs <= 0 || toMs >= durationMs - 1000)
        {
            return $"{range} (all of it)";
        }
        return $"{range} (first {Math.Max(1, (int)Math.Round(100.0 * toMs / durationMs))}%)";
    }

    // How a version came to be: a restored copy repeats the text of an earlier version, a hand edit is a person's, the first generated one came after upload.
    public static string HowMade(IReadOnlyList<SummaryVersion> all, SummaryVersion version)
    {
        if (all.Any(v => v.Number < version.Number && v.Markdown == version.Markdown))
        {
            return "restored";
        }
        if (version.Kind == SummaryVersionKind.Edited)
        {
            return "edited by hand";
        }
        return all.Any(v => v.Number < version.Number && v.Kind == SummaryVersionKind.Generated) ? "regenerated" : "after upload";
    }

    public static string VersionLabel(IReadOnlyList<SummaryVersion> all, SummaryVersion version)
    {
        var how = HowMade(all, version);
        if (version.Kind == SummaryVersionKind.Edited)
        {
            return how == "restored" ? "Edited by hand · restored" : "Edited by hand";
        }
        return $"{version.TemplateName ?? "Summary"} · {how}";
    }

    // The list pill (W11) for a recording with no current version.
    public static string RunningPill(SummaryState state, int partsDone, int partsTotal) => state switch
    {
        SummaryState.Detecting => "Detecting type",
        SummaryState.Summarising => partsTotal > 1 ? $"Part {Math.Min(partsDone + 1, partsTotal)} of {partsTotal}" : "Summarising",
        SummaryState.Combining => "Combining",
        SummaryState.Waiting => WAITING_FOR_MODEL,
        _ => "Queued",
    };

    public static string Preview(string markdown)
    {
        const int limit = 400;
        if (markdown.Length <= limit)
        {
            return markdown;
        }
        var cut = markdown.LastIndexOf('\n', limit - 1);
        return markdown[..(cut > 0 ? cut + 1 : limit)];
    }

    public static string SampleRange(long fromMs, long toMs) => $"{Clock(fromMs)}–{Clock(toMs)}";

    private static string Clock(long ms)
    {
        var time = TimeSpan.FromMilliseconds(ms);
        return time.TotalHours >= 1 ? $"{(int)time.TotalHours}:{time.Minutes:00}:{time.Seconds:00}" : $"{time.Minutes:00}:{time.Seconds:00}";
    }
}
