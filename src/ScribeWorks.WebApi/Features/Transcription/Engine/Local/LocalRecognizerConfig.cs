using ScribeWorks.WebApi.Features.Transcription.Models;
using SherpaOnnx;

namespace ScribeWorks.WebApi.Features.Transcription.Engine.Local;

// Builds the sherpa-onnx recognizer config for a K1 model, and picks the language a model is told. Pure, so the configs of models
// that are too big to run in CI are still checked by a unit test.
public static class LocalRecognizerConfig
{
    // The language a Cohere Transcribe model is told when none of the phrase's codes is one of its own.
    public const string COHERE_DEFAULT_LANGUAGE = "en";

    public const int SAMPLE_RATE = 16000;

    private static readonly char[] SUBTAG_SEPARATORS = ['-', '_'];

    // At most four threads: the server shares its cores with requests and the speaker job, and the spike measured on four.
    public static int Threads => Math.Clamp(Environment.ProcessorCount, 1, 4);

    // The language to hand the engine for these codes: the first code the model knows, else "" for Whisper (it detects) and
    // the default for Cohere. A transducer takes no language. A code the model doesn't know never reaches the engine.
    public static string LanguageFor(LocalSpeechModel model, IReadOnlyList<string> languageCodes)
    {
        if (model.Engine == SpeechEngineKind.Transducer)
        {
            return "";
        }

        foreach (var code in languageCodes)
        {
            if (string.IsNullOrWhiteSpace(code))
            {
                continue;
            }

            var primary = code.Trim().Split(SUBTAG_SEPARATORS)[0].ToLowerInvariant();
            if (model.Languages.Contains(primary))
            {
                return primary;
            }
        }

        return model.Engine == SpeechEngineKind.CohereTranscribe ? COHERE_DEFAULT_LANGUAGE : "";
    }

    // The files are looked up by the part of their name that says what they are, so every catalog layout works. A weights file
    // ("encoder.int8.onnx.data") is read by the engine next to its graph and isn't named in the config.
    public static OfflineRecognizerConfig Build(LocalSpeechModel model, string folder, string language)
    {
        string Path(string part) => System.IO.Path.Combine(folder, model.Files.Single(f => IsGraph(f, part)).Name);

        var config = new OfflineRecognizerConfig();
        config.ModelConfig.Tokens = System.IO.Path.Combine(folder, model.Files.Single(f => f.Name.EndsWith("tokens.txt", StringComparison.Ordinal)).Name);
        config.ModelConfig.NumThreads = Threads;
        config.ModelConfig.Debug = 0;
        config.ModelConfig.Provider = "cpu";
        switch (model.Engine)
        {
            case SpeechEngineKind.Whisper:
                config.ModelConfig.Whisper.Encoder = Path("encoder");
                config.ModelConfig.Whisper.Decoder = Path("decoder");
                config.ModelConfig.Whisper.Language = language;
                config.ModelConfig.Whisper.Task = "transcribe";
                break;
            case SpeechEngineKind.CohereTranscribe:
                config.ModelConfig.CohereTranscribe.Encoder = Path("encoder");
                config.ModelConfig.CohereTranscribe.Decoder = Path("decoder");
                config.ModelConfig.CohereTranscribe.Language = language;
                config.ModelConfig.CohereTranscribe.UsePunct = 1;
                config.ModelConfig.CohereTranscribe.UseItn = 1;
                break;
            case SpeechEngineKind.Transducer:
                config.ModelConfig.Transducer.Encoder = Path("encoder");
                config.ModelConfig.Transducer.Decoder = Path("decoder");
                config.ModelConfig.Transducer.Joiner = Path("joiner");
                config.ModelConfig.ModelType = "nemo_transducer";
                break;
            default:
                throw new ArgumentOutOfRangeException(nameof(model), model.Engine, "No recognizer config for this engine kind.");
        }

        return config;
    }

    private static bool IsGraph(ModelFile file, string part)
        => file.Name.EndsWith(".onnx", StringComparison.Ordinal) && file.Name.Contains(part, StringComparison.Ordinal);
}
