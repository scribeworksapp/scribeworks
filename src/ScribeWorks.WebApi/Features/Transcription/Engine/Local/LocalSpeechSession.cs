using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Transcription.Models;
using SherpaOnnx;

namespace ScribeWorks.WebApi.Features.Transcription.Engine.Local;

// One sherpa-onnx recognizer for one file. It is the only owner of the native objects: a decode and a dispose never overlap,
// the recognizer is freed on dispose, and when the language has to change the old recognizer is freed before the new one loads,
// so two large models are never in memory at once.
public sealed class LocalSpeechSession : ISpeechSession
{
    private readonly LocalSpeechModel model;
    private readonly string folder;
    private readonly SemaphoreSlim gate = new(1, 1);
    private OfflineRecognizer? recognizer;
    private string language;
    private long audioMs;
    private bool disposed;

    private LocalSpeechSession(LocalSpeechModel model, string folder)
    {
        this.model = model;
        this.folder = folder;
        language = LocalRecognizerConfig.LanguageFor(model, []);
    }

    public string EngineLabel => $"sherpa-onnx:{model.Id}";

    public SpeechUsage Usage => new(Interlocked.Read(ref audioMs), null, CostSource.Free);

    // Loads the model from the folder. Throws SpeechModelUnavailableException when a file is missing or the engine can't load it.
    public static LocalSpeechSession Open(LocalSpeechModel model, string folder)
    {
        var missing = model.Files.Where(f => !File.Exists(Path.Combine(folder, f.Name))).Select(f => f.Name).ToList();
        if (missing.Count > 0)
        {
            throw new SpeechModelUnavailableException($"The local speech model {model.Id} is missing {string.Join(", ", missing)} in {folder}.");
        }

        var session = new LocalSpeechSession(model, folder);
        try
        {
            session.Load();
            return session;
        }
        catch
        {
            session.recognizer?.Dispose();
            session.gate.Dispose();
            throw;
        }
    }

    public async Task<PhraseText> TranscribeAsync(float[] samples16k, IReadOnlyList<string> languageCodes, CancellationToken cancellationToken)
    {
        await gate.WaitAsync(cancellationToken);
        try
        {
            ObjectDisposedException.ThrowIf(disposed, this);
            var wanted = LocalRecognizerConfig.LanguageFor(model, languageCodes);
            var text = await Task.Run(() => Decode(samples16k, wanted), cancellationToken);
            Interlocked.Add(ref audioMs, (long)samples16k.Length * 1000 / LocalRecognizerConfig.SAMPLE_RATE);
            // Whisper with no code detects the language and doesn't say which, so the line has none.
            return new PhraseText(text, wanted == "" ? null : wanted);
        }
        finally
        {
            gate.Release();
        }
    }

    public async ValueTask DisposeAsync()
    {
        await gate.WaitAsync();
        try
        {
            if (disposed)
            {
                return;
            }

            disposed = true;
            recognizer?.Dispose();
            recognizer = null;
        }
        finally
        {
            gate.Release();
        }
    }

    private string Decode(float[] samples, string wanted)
    {
        if (samples.Length == 0)
        {
            return "";
        }

        if (recognizer == null || wanted != language)
        {
            // Free first, then load: the old model's memory is gone before the new one's is taken.
            recognizer?.Dispose();
            recognizer = null;
            language = wanted;
            Load();
        }

        using var stream = recognizer!.CreateStream();
        stream.AcceptWaveform(LocalRecognizerConfig.SAMPLE_RATE, samples);
        recognizer.Decode(stream);
        return stream.Result.Text.Trim();
    }

    private void Load()
    {
        try
        {
            recognizer = new OfflineRecognizer(LocalRecognizerConfig.Build(model, folder, language));
        }
        catch (Exception e) when (e is not SpeechModelUnavailableException)
        {
            throw new SpeechModelUnavailableException($"The engine couldn't load the speech model {model.Id}: {e.Message}");
        }
    }
}
