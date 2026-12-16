using System.IO.Compression;
using System.Text.Encodings.Web;
using System.Text.Json;
using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Recordings.Blobs;
using ScribeWorks.WebApi.Features.Speakers.Engine;

namespace ScribeWorks.WebApi.Features.Corrections.Export;

[RegisterPerRequest(For = typeof(ICorrectionsExportWriter))]
public class CorrectionsExportWriter(IBlobStore blobs) : ICorrectionsExportWriter
{
    public const string MANIFEST_ENTRY = "manifest.jsonl";
    public const string SUMMARY_ENTRY = "export.json";

    private const int MS_PER_SECOND = 1000;
    private const string AUDIO_MISSING = "audio_missing";
    private const string AUDIO_UNREADABLE = "audio_unreadable";

    private static readonly string[] REASON_ORDER = [ExportLines.SPLIT_CUT, ExportLines.HISTORY_INCONSISTENT, ExportLines.NO_TIME_SPAN, AUDIO_MISSING, AUDIO_UNREADABLE];

    // The file records carry their own snake_case names. Not the API's options: nulls are written and Thai stays readable (C5).
    public static readonly JsonSerializerOptions JsonOptions = new()
    {
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
        DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.Never,
        PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower,
        WriteIndented = false,
    };

    private static readonly JsonSerializerOptions IndentedOptions = new(JsonOptions) { WriteIndented = true };

    public async Task WriteAsync(ExportSelection selection, Stream stream, CancellationToken cancellationToken)
    {
        // An unknown reason is a bug in the selection: fail before any clip is cut.
        selection.LeftOut.ToList().ForEach(l => ReasonRank(l.Reason));
        var written = new List<(ExportRecording Recording, ExportManifestLine Line)>();
        var leftOut = selection.LeftOut.ToList();
        // The archive is disposed only when everything was written, because disposing writes the central directory: a failure half way
        // must not leave a zip that opens and looks complete. Nothing leaks, as the stream is left open and owned by the caller.
        var archive = await ZipArchive.CreateAsync(stream, ZipArchiveMode.Create, leaveOpen: true, entryNameEncoding: null, cancellationToken);
        foreach (var recording in selection.Recordings)
        {
            leftOut.AddRange(await WriteRecordingAsync(archive, stream, recording, written, cancellationToken));
        }

        await AddAsync(archive, stream, MANIFEST_ENTRY, ManifestOf(written.Select(w => w.Line)), cancellationToken);
        await AddAsync(archive, stream, SUMMARY_ENTRY, JsonSerializer.SerializeToUtf8Bytes(SummaryOf(selection.Days, written, leftOut), IndentedOptions), cancellationToken);
        await archive.DisposeAsync();

        // The archive's disposal can leave a last small write held in the output stream.
        await stream.FlushAsync(cancellationToken);
    }

    // Writes one recording's clips, and returns the lines it had to leave out. The audio file is fetched once and removed after the lines.
    private async Task<List<ExportLeftOut>> WriteRecordingAsync(
        ZipArchive archive,
        Stream stream,
        ExportRecording recording,
        List<(ExportRecording Recording, ExportManifestLine Line)> written,
        CancellationToken cancellationToken)
    {
        LocalBlobFile file;
        try
        {
            file = await blobs.GetLocalFileAsync(recording.AudioBlobKey, cancellationToken);
        }
        catch (FileNotFoundException)
        {
            return [new ExportLeftOut(AUDIO_MISSING, recording.Lines.Count)];
        }

        var unreadable = 0;
        await using (file.ConfigureAwait(false))
        {
            foreach (var line in recording.Lines)
            {
                var samples = await ReadClipAsync(file.Path, line, cancellationToken);
                if (samples.Length == 0)
                {
                    unreadable++;
                    continue;
                }

                var name = $"audio/{line.Id}.wav";
                await AddAsync(archive, stream, name, WavClip.From(samples), cancellationToken);
                written.Add((recording, ManifestLineOf(recording, line, name, samples.Length)));
            }
        }

        return unreadable > 0 ? [new ExportLeftOut(AUDIO_UNREADABLE, unreadable)] : [];
    }

    // Empty when ffmpeg failed or the line starts past the end of the audio. Cancellation is not caught.
    private static async Task<float[]> ReadClipAsync(string path, ExportLine line, CancellationToken cancellationToken)
    {
        try
        {
            return await FfmpegPcmReader.ReadAsync(path, (int)line.StartMs, (int)(line.EndMs - line.StartMs), cancellationToken);
        }
        catch (DiarizationException)
        {
            return [];
        }
    }

    private static ExportManifestLine ManifestLineOf(ExportRecording recording, ExportLine line, string audioPath, int sampleCount)
        => new(
            audioPath,
            DurationOf(sampleCount),
            line.Text,
            line.Id,
            recording.Id,
            recording.Person,
            line.Index,
            Math.Round((double)line.StartMs / MS_PER_SECOND, 3, MidpointRounding.AwayFromZero),
            line.HeardText,
            line.CleanText,
            line.Language,
            line.Changes.Select(c => new ExportManifestChange(c.Kind, c.Before, c.After, c.CleanBefore, c.CleanAfter)).ToList(),
            line.Run.SpeechModel,
            line.Run.ModelFileVersion,
            line.Run.Transcribed,
            line.Run.Phone,
            line.Run.AppVersion,
            line.Run.OsVersion,
            line.Run.VocabularyHints,
            line.CleanupMode,
            line.CleanupModel);

    private static double DurationOf(int sampleCount) => Math.Round((double)sampleCount / WavClip.SAMPLE_RATE, 3, MidpointRounding.AwayFromZero);

    private static byte[] ManifestOf(IEnumerable<ExportManifestLine> lines)
    {
        using var content = new MemoryStream();
        foreach (var line in lines)
        {
            content.Write(JsonSerializer.SerializeToUtf8Bytes(line, JsonOptions));
            content.WriteByte((byte)'\n');
        }

        return content.ToArray();
    }

    private static async Task AddAsync(ZipArchive archive, Stream stream, string name, byte[] content, CancellationToken cancellationToken)
    {
        var entry = archive.CreateEntry(name, CompressionLevel.NoCompression);
        var entryStream = await entry.OpenAsync(cancellationToken);
        await entryStream.WriteAsync(content, cancellationToken);
        await entryStream.DisposeAsync();
        await stream.FlushAsync(cancellationToken);
    }

    private static ExportSummaryFile SummaryOf(int days, List<(ExportRecording Recording, ExportManifestLine Line)> written, List<ExportLeftOut> leftOut)
        => new(
            ExportSummaryFile.FORMAT,
            ExportSummaryFile.VERSION,
            days,
            written.Count,
            Math.Round(written.Sum(w => w.Line.Duration), 1, MidpointRounding.AwayFromZero),
            written.Select(w => w.Recording.Id).Distinct().Count(),
            written.Select(w => w.Recording.Person).Distinct().Count(),
            MergedLeftOut(leftOut));

    // C5 has these five reasons and no other, so an unknown one is a bug in the selection.
    private static int ReasonRank(string reason)
    {
        var rank = Array.IndexOf(REASON_ORDER, reason);
        return rank >= 0 ? rank : throw new InvalidOperationException($"Unknown left-out reason '{reason}'.");
    }

    // Only reasons with lines, in C5's order; a reason the selection and the writer both have is added up.
    private static List<ExportLeftOut> MergedLeftOut(List<ExportLeftOut> leftOut)
        => leftOut
            .Where(l => l.Lines > 0)
            .GroupBy(l => l.Reason)
            .Select(g => (Rank: ReasonRank(g.Key), Entry: new ExportLeftOut(g.Key, g.Sum(l => l.Lines))))
            .OrderBy(r => r.Rank)
            .Select(r => r.Entry)
            .ToList();
}
