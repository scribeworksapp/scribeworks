using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Transcription.Models;
using SherpaOnnx;

namespace ScribeWorks.WebApi.Features.Transcription.Engine.Local;

// One sherpa-onnx recognizer for one file. It is the only owner of the native objects: a decode and a dispose never overlap,
// the recognizer is loaded once and freed on dispose. A phrase in another language tells the loaded model so: loading again would
// take seconds and gigabytes at every change in a meeting held in two languages.
public sealed class LocalSpeechSession : ISpeechSession
{
    private readonly LocalSpeechModel model;
    private readonly string folder;
    private readonly SemaphoreSlim gate = new(1, 1);
    private readonly OfflineRecognizer recognizer;
    private string language;
    private long audioMs;
    private bool disposed;

    private LocalSpeechSession(LocalSpeechModel model, string folder)
    {
        this.model = model;
        this.folder = folder;
        language = LocalRecognizerConfig.LanguageFor(model, []);
        recognizer = new OfflineRecognizer(LocalRecognizerConfig.Build(model, folder, language));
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

        try
        {
            return new LocalSpeechSession(model, folder);
        }
        catch (Exception e)
        {
            throw new SpeechModelUnavailableException($"The engine couldn't load the speech model {model.Id}: {e.Message}");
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
            recognizer.Dispose();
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

        if (model.Engine == SpeechEngineKind.Whisper && wanted != language)
        {
            recognizer.SetConfig(LocalRecognizerConfig.Build(model, folder, wanted));
            language = wanted;
        }

        using var stream = recognizer.CreateStream();
        if (model.Engine == SpeechEngineKind.CohereTranscribe)
        {
            // Cohere takes its language per phrase. Its recognizer has no SetConfig.
            stream.SetOption("language", wanted);
        }

        stream.AcceptWaveform(LocalRecognizerConfig.SAMPLE_RATE, samples);
        recognizer.Decode(stream);
        return stream.Result.Text.Trim();
    }
}
