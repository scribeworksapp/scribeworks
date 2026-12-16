using System.Globalization;
using ScribeWorks.WebApi.Features.Corrections.Contracts;

namespace ScribeWorks.WebApi.Features.Corrections.Export;

// The export panel's one-line summary (C5): "187 corrected lines · 19 min of audio · 4 people".
public static class ExportLabels
{
    private const long MS_PER_MINUTE = 60_000;
    private const int MINUTES_PER_HOUR = 60;

    // The page's export field for a selection: lines, total clip length (end minus start) and distinct people.
    public static CorrectionsExportView ViewOf(ExportSelection selection)
    {
        var lines = selection.Recordings.SelectMany(r => r.Lines).ToList();
        var audioMs = lines.Sum(l => l.EndMs - l.StartMs);
        var people = selection.Recordings.Select(r => r.Person).Distinct().Count();
        return new CorrectionsExportView(lines.Count, Summary(lines.Count, audioMs, people));
    }

    public static string Summary(int lines, long audioMs, int people)
        => string.Create(CultureInfo.InvariantCulture, $"{lines} corrected {(lines == 1 ? "line" : "lines")} · {Audio(audioMs)} of audio · {people} {(people == 1 ? "person" : "people")}");

    // Minutes round half away from zero, to 1 min at least when there is any audio, and from 60 minutes on read as hours and minutes.
    private static string Audio(long audioMs)
    {
        if (audioMs <= 0)
        {
            return "0 min";
        }

        var minutes = Math.Max(1, (long)Math.Round((double)audioMs / MS_PER_MINUTE, MidpointRounding.AwayFromZero));
        if (minutes < MINUTES_PER_HOUR)
        {
            return string.Create(CultureInfo.InvariantCulture, $"{minutes} min");
        }

        var (hours, rest) = Math.DivRem(minutes, MINUTES_PER_HOUR);
        return rest == 0 ? string.Create(CultureInfo.InvariantCulture, $"{hours} h") : string.Create(CultureInfo.InvariantCulture, $"{hours} h {rest} min");
    }
}
