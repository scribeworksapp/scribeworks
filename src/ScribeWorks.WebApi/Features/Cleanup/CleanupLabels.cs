using System.Globalization;
using ScribeWorks.WebApi.Features.Cleanup.Contracts;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Cleanup.Engine;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Summaries;
using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Features.Cleanup;

// The words the pill, the card and the banners use (S9 to S16, W6, W7). Pure: every label is made from stored values.
public static class CleanupLabels
{
    // D16: the provider is down and the job tries again every 5 minutes.
    public const string WAITING_FOR_MODEL = "Waiting for the AI model";

    private static readonly CultureInfo Culture = CultureInfo.InvariantCulture;

    public static string Mode(CleanupMode mode) => mode switch
    {
        CleanupMode.Verbatim => "Verbatim",
        CleanupMode.Light => "Light",
        _ => "Polished",
    };

    public static IReadOnlyList<CleanupModeView> Modes(CleanupMode defaultMode) =>
    [
        new("verbatim", "Verbatim", "Every word kept. Fixes punctuation, casing and vocabulary words.", defaultMode == CleanupMode.Verbatim),
        new("light", "Light", "Also removes fillers (um, uh, you know), repeats and false starts. Adds paragraphs.", defaultMode == CleanupMode.Light),
        new("polished", "Polished", "Also smooths broken sentences and grammar. Never adds facts or changes what was said.", defaultMode == CleanupMode.Polished),
    ];

    public static int Percent(CleanTranscript row) => row.PartsTotal <= 0 ? 0 : Math.Clamp(row.PartsDone * 100 / row.PartsTotal, 0, 100);

    // "part 2 of 5", or null before the parts are known.
    public static string? PartLabel(CleanTranscript row)
        => row.PartsTotal <= 0 ? null : $"part {Math.Min(row.PartsDone + 1, row.PartsTotal)} of {row.PartsTotal}";

    public static string Pill(CleanTranscript? row, string noRowState) => row == null
        ? noRowState switch
        {
            CleanupStates.Off => "Clean-up off",
            CleanupStates.NotSetUp => "Not set up",
            _ => "Not cleaned up",
        }
        : row.State switch
        {
            CleanTranscriptState.Queued => "Waiting to clean up",
            CleanTranscriptState.Running => $"Cleaning up {Percent(row)}%",
            CleanTranscriptState.Partial => $"Cleaned {row.PartsDone} of {row.PartsTotal} parts",
            CleanTranscriptState.Waiting => WAITING_FOR_MODEL,
            CleanTranscriptState.Failed => "Clean-up failed",
            _ => $"Cleaned · {Mode(row.Mode ?? row.RequestedMode)}",
        };

    public static string StateName(CleanTranscriptState state) => state switch
    {
        CleanTranscriptState.Queued => CleanupStates.Queued,
        CleanTranscriptState.Running => CleanupStates.Running,
        CleanTranscriptState.Partial => CleanupStates.Partial,
        CleanTranscriptState.Waiting => CleanupStates.Waiting,
        CleanTranscriptState.Failed => CleanupStates.Failed,
        _ => CleanupStates.Ready,
    };

    public static string Failure(LlmFailureKind? kind) => kind switch
    {
        LlmFailureKind.Unreachable => "The AI model couldn't be reached.",
        LlmFailureKind.TimedOut => "The AI model didn't answer in time.",
        LlmFailureKind.Unauthorized => "The AI model rejected the key.",
        LlmFailureKind.ModelNotFound => "The AI model wasn't found on the server.",
        LlmFailureKind.RateLimited => "The AI model is busy and asked us to slow down.",
        LlmFailureKind.ContextTooLong => "The text was too long for the AI model.",
        LlmFailureKind.ServerError => "The AI model had an error.",
        LlmFailureKind.BadResponse => "The AI model's reply was empty or not understood.",
        _ => "Clean-up didn't finish.",
    };

    public static string Times(long startMs) => RecordingLabels.Time(startMs);

    public static CleanupCardView Card(CleanTranscript row, TimeSpan offset, IReadOnlyList<string> vocabularyWords)
    {
        var mode = Mode(row.Mode ?? row.RequestedMode);
        var cleaned = row.CleanedAt is { } at ? SummaryLabels.Moment(at, offset) : "";
        var vocabulary = "none";
        if (row.VocabularyFixes > 0)
        {
            vocabulary = $"{Count(row.VocabularyFixes, "fix", "fixes")}, {Count(vocabularyWords.Count, "word", "words")}: {string.Join(", ", vocabularyWords)}";
        }
        var keptRaw = row.KeptRawCount == 0 ? "none" : Count(row.KeptRawCount, "line", "lines");
        return new CleanupCardView(
            mode,
            cleaned,
            row.ModelName ?? "",
            $"{Count(row.RemovedWords, "word", "words")} removed · {Count(row.Rewrites, "rewrite", "rewrites")}",
            vocabulary,
            keptRaw);
    }

    public static string Count(int n, string one, string many) => $"{n.ToString("N0", Culture)} {(n == 1 ? one : many)}";

    // The clock times a failed part covers, from the raw segments at its first and last index. An index with no raw segment takes the nearest one.
    public static FailedPartView FailedPart(FailedPart part, IReadOnlyList<RecordingSegment> segments)
    {
        if (segments.Count == 0)
        {
            return new FailedPartView(part.PartIndex, Times(0), Times(0));
        }
        var from = segments.FirstOrDefault(s => s.Index >= part.FromIndex) ?? segments[^1];
        var to = segments.LastOrDefault(s => s.Index <= part.ToIndex) ?? segments[0];
        return new FailedPartView(part.PartIndex, Times(from.StartMs), Times(to.EndMs));
    }
}
