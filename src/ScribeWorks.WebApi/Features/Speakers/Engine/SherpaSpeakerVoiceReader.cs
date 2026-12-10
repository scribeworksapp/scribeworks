using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Recordings;

namespace ScribeWorks.WebApi.Features.Speakers.Engine;

// Makes each speaker's voice from a stored recording and the speaker's stored turns, with the diarizer's centroid rule: up to 20
// of the longest turns of at least a second. It finds the local audio file through the blob store and disposes it at the end, then
// reads only the picked stretches with ffmpeg, one speaker at a time, and hands them to SherpaEngine, which embeds each under its
// gate. The gate is free while ffmpeg runs. Voices are in memory for this call only.
[RegisterSingleton(For = typeof(ISpeakerVoiceReader))]
public class SherpaSpeakerVoiceReader(IBlobStore blobs, SherpaEngine engine) : ISpeakerVoiceReader
{
    private const int CENTROID_TURNS = 20;

    public async Task<IReadOnlyDictionary<int, ClusterVoice>> VoicesAsync(
        string audioBlobKey, IReadOnlyDictionary<int, IReadOnlyList<SpeakerTurn>> turnsBySpeaker, CancellationToken ct)
    {
        var voices = new Dictionary<int, ClusterVoice>();
        await using var file = await blobs.GetLocalFileAsync(audioBlobKey, ct);
        foreach (var (speaker, turns) in turnsBySpeaker)
        {
            var picked = Pick(turns);
            if (picked.Count == 0)
            {
                continue;
            }

            var (samples, stretches) = await ReadStretchesAsync(file.Path, picked, ct);
            var centroid = await engine.CentroidAsync(samples, stretches, ct);
            if (centroid.Length > 0)
            {
                // SpeechMs is all of the speaker's speech, as the diarizer's window speakers count it.
                voices[speaker] = new ClusterVoice(centroid.Select(x => (float)x).ToArray(), turns.Sum(turn => turn.EndMs - turn.StartMs));
            }
        }

        return voices;
    }

    // The turns the centroid rule picks: at least a second long, the 20 longest. Pure.
    public static IReadOnlyList<SpeakerTurn> Pick(IReadOnlyList<SpeakerTurn> turns) => turns
        .Where(turn => turn.EndMs - turn.StartMs >= SpeakerTuning.MIN_PIECE_MS)
        .OrderByDescending(turn => turn.EndMs - turn.StartMs)
        .Take(CENTROID_TURNS)
        .ToList();

    // The picked stretches read one by one and laid end to end in one array, with where each now sits in it, in milliseconds.
    private static async Task<(float[] Samples, IReadOnlyList<(int Start, int End)> Stretches)> ReadStretchesAsync(
        string path, IReadOnlyList<SpeakerTurn> picked, CancellationToken ct)
    {
        var pieces = new List<float[]>();
        var stretches = new List<(int Start, int End)>();
        var length = 0;
        foreach (var turn in picked)
        {
            var piece = await FfmpegPcmReader.ReadAsync(path, turn.StartMs, turn.EndMs - turn.StartMs, ct);
            if (piece.Length == 0)
            {
                continue;
            }

            var startMs = (int)((long)length * 1000 / FfmpegPcmReader.SAMPLE_RATE);
            length += piece.Length;
            stretches.Add((startMs, (int)((long)length * 1000 / FfmpegPcmReader.SAMPLE_RATE)));
            pieces.Add(piece);
        }

        var samples = new float[length];
        var at = 0;
        foreach (var piece in pieces)
        {
            piece.CopyTo(samples, at);
            at += piece.Length;
        }

        return (samples, stretches);
    }
}
