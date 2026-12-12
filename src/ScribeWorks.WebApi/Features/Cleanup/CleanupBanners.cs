using System.Text.RegularExpressions;
using ScribeWorks.WebApi.Features.Cleanup.Contracts;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Cleanup.Engine;
using ScribeWorks.WebApi.Features.Vocabulary;

namespace ScribeWorks.WebApi.Features.Cleanup;

// The notice above the transcript. Pure. When more than one applies the order is failed, partFailed, vocabularyChanged, keptRaw.
public static class CleanupBanners
{
    private const string SHOWING_RAW = "Showing the raw text until it's done. About a minute.";

    // canAct is false for someone who only views the recording: they get the words but no button.
    public static CleanupBannerView? For(
        CleanTranscript? row, string noRowState, CleanupMode defaultMode, bool isAdmin, bool canAct, IReadOnlyList<FailedPartView> failedParts,
        NewWord? newWord)
    {
        if (row == null)
        {
            return NoRow(noRowState, defaultMode, isAdmin, canAct);
        }

        return row.State switch
        {
            CleanTranscriptState.Queued => new("running", "Waiting to clean up", SHOWING_RAW, null),
            CleanTranscriptState.Running => new("running", CleanupLabels.PartLabel(row) is { } part ? $"Cleaning up · {part}" : "Cleaning up", SHOWING_RAW, null),
            CleanTranscriptState.Waiting => new("running", CleanupLabels.WAITING_FOR_MODEL, "Showing the raw text. It tries again every 5 minutes.", null),
            CleanTranscriptState.Failed => new("failed", "Clean-up failed", $"{CleanupLabels.Failure(row.FailureKind)} Showing the raw text.", canAct ? new("retry", "Retry", null) : null),
            CleanTranscriptState.Partial => PartFailed(row, failedParts, canAct),
            _ => newWord is { } word ? VocabularyChanged(word, canAct) : KeptRaw(row),
        };
    }

    private static CleanupBannerView? NoRow(string state, CleanupMode defaultMode, bool isAdmin, bool canAct) => state switch
    {
        CleanupStates.NotSetUp => new("notSetUp", "Clean-up isn't set up", "An admin needs to add an AI model. Your vocabulary still helps the phone transcribe.",
            isAdmin ? new CleanupActionView("setUp", "Set up an AI model", null) : null),
        CleanupStates.Off => new("off", "Not cleaned up", "Clean-up of new recordings is off in your settings.", CleanUp(defaultMode, canAct)),
        _ => new("off", "Not cleaned up", "This recording was uploaded before clean-up was on.", CleanUp(defaultMode, canAct)),
    };

    private static CleanupActionView? CleanUp(CleanupMode defaultMode, bool canAct)
        => canAct ? new CleanupActionView("cleanUp", $"Clean up · {CleanupLabels.Mode(defaultMode)}", null) : null;

    private static CleanupBannerView PartFailed(CleanTranscript row, IReadOnlyList<FailedPartView> failedParts, bool canAct)
    {
        var ranges = string.Join(", ", failedParts.Select(p => $"{p.FromLabel}–{p.ToLabel}"));
        var verb = failedParts.Count == 1 ? "failed and shows" : "failed and show";
        var text = failedParts.Count == 0 ? "Some parts failed and show raw." : $"{ranges} {verb} raw.";
        CleanupActionView? action = null;
        if (canAct && failedParts.Count > 0)
        {
            action = new("retryPart", failedParts.Count == 1 ? "Retry part" : "Retry first part", failedParts[0].PartIndex);
        }
        return new("partFailed", $"Cleaned {row.PartsDone} of {row.PartsTotal} parts", text, action);
    }

    private static CleanupBannerView VocabularyChanged(NewWord word, bool canAct)
    {
        var times = word.Count switch { 1 => "once", 2 => "twice", _ => $"{word.Count} times" };
        return new("vocabularyChanged", "A new word could apply here", $"{word.WriteAs}: the raw text has \"{word.HeardAs}\" {times}.",
            canAct ? new("cleanUpAgain", "Clean up again", null) : null);
    }

    private static CleanupBannerView? KeptRaw(CleanTranscript row) => row.KeptRawCount == 0
        ? null
        : new("keptRaw", $"{CleanupLabels.Count(row.KeptRawCount, "line", "lines")} kept as heard",
            "The model changed too much of them, so they show raw. See them in Changes.", null);

    /// <summary>How many times a heard-as form is in the raw text, as a whole word (WholeWordBoundary, without the vocabulary pass's hyphen case).</summary>
    public static int Occurrences(string text, string form)
    {
        var pattern = string.Join(@"\s+", form.Split(' ', StringSplitOptions.RemoveEmptyEntries).Select(Regex.Escape));
        return pattern.Length == 0
            ? 0
            : Regex.Matches(text, WholeWordBoundary.Wrap(form.Trim(), pattern, hyphenRule: false), RegexOptions.IgnoreCase | RegexOptions.CultureInvariant, TimeSpan.FromSeconds(2)).Count;
    }
}

/// <summary>A heard-as form added after the run that this recording's raw text holds, with the term it belongs to.</summary>
public sealed record NewWord(string WriteAs, string HeardAs, int Count);
