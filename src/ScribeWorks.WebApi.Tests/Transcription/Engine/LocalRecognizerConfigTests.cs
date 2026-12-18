using ScribeWorks.WebApi.Features.Transcription.Engine.Local;
using ScribeWorks.WebApi.Features.Transcription.Models;

namespace ScribeWorks.WebApi.Tests.Transcription.Engine;

// The recognizer configs of the catalog models. The real Cohere and Parakeet models are too big for CI, so their configs are
// checked here without loading anything.
[TestFixture]
public class LocalRecognizerConfigTests
{
    private const string FOLDER = "/models/x";

    private static LocalSpeechModel Model(string id) => SpeechModelCatalog.Find(id)!;

    [Test]
    public void Build_ForCohere_ShouldNameEncoderDecoderTokensAndLanguage()
    {
        var config = LocalRecognizerConfig.Build(Model("cohere-transcribe-v1-int8"), FOLDER, "fr");

        config.ModelConfig.CohereTranscribe.Encoder.ShouldBe("/models/x/encoder.int8.onnx");
        config.ModelConfig.CohereTranscribe.Decoder.ShouldBe("/models/x/decoder.int8.onnx");
        config.ModelConfig.CohereTranscribe.Language.ShouldBe("fr");
        config.ModelConfig.CohereTranscribe.UsePunct.ShouldBe(1);
        config.ModelConfig.CohereTranscribe.UseItn.ShouldBe(1);
        config.ModelConfig.Tokens.ShouldBe("/models/x/tokens.txt");
        config.ModelConfig.Whisper.Encoder.ShouldBeNullOrEmpty();
        config.ModelConfig.Transducer.Encoder.ShouldBeNullOrEmpty();
    }

    [Test]
    public void Build_ForParakeet_ShouldNameTheThreeTransducerGraphsAndTheModelType()
    {
        var config = LocalRecognizerConfig.Build(Model("parakeet-tdt-0.6b-v3-int8"), FOLDER, "");

        config.ModelConfig.Transducer.Encoder.ShouldBe("/models/x/encoder.int8.onnx");
        config.ModelConfig.Transducer.Decoder.ShouldBe("/models/x/decoder.int8.onnx");
        config.ModelConfig.Transducer.Joiner.ShouldBe("/models/x/joiner.int8.onnx");
        config.ModelConfig.ModelType.ShouldBe("nemo_transducer");
        config.ModelConfig.Tokens.ShouldBe("/models/x/tokens.txt");
        config.ModelConfig.CohereTranscribe.Encoder.ShouldBeNullOrEmpty();
    }

    [TestCase("whisper-large-v3-turbo-int8", "turbo-encoder.int8.onnx", "turbo-decoder.int8.onnx", "turbo-tokens.txt")]
    [TestCase("whisper-large-v3-int8", "large-v3-encoder.int8.onnx", "large-v3-decoder.int8.onnx", "large-v3-tokens.txt")]
    public void Build_ForWhisper_ShouldNameEncoderDecoderTokensAndTranscribe(string id, string encoder, string decoder, string tokens)
    {
        var config = LocalRecognizerConfig.Build(Model(id), FOLDER, "de");

        config.ModelConfig.Whisper.Encoder.ShouldBe($"{FOLDER}/{encoder}");
        config.ModelConfig.Whisper.Decoder.ShouldBe($"{FOLDER}/{decoder}");
        config.ModelConfig.Whisper.Language.ShouldBe("de");
        config.ModelConfig.Whisper.Task.ShouldBe("transcribe");
        config.ModelConfig.Tokens.ShouldBe($"{FOLDER}/{tokens}");
    }

    [Test]
    public void Build_ForCohere_ShouldNotNameTheWeightsFile()
    {
        var config = LocalRecognizerConfig.Build(Model("cohere-transcribe-v1-int8"), FOLDER, "en");

        config.ModelConfig.CohereTranscribe.Encoder.ShouldNotEndWith(".data");
    }

    [Test]
    public void LanguageFor_Whisper_ShouldTakeTheFirstKnownCodeAndSkipUnknownOnes()
    {
        var whisper = Model("whisper-large-v3-turbo-int8");

        LocalRecognizerConfig.LanguageFor(whisper, ["", "xx", "FR-ca", "de"]).ShouldBe("fr");
    }

    [Test]
    public void LanguageFor_WhisperWithNoKnownCode_ShouldBeEmptyToDetect()
    {
        var whisper = Model("whisper-large-v3-turbo-int8");

        LocalRecognizerConfig.LanguageFor(whisper, ["xx", "zzz"]).ShouldBe("");
        LocalRecognizerConfig.LanguageFor(whisper, []).ShouldBe("");
    }

    [Test]
    public void LanguageFor_Cohere_ShouldUseItsOwnListAndOtherwiseItsDefault()
    {
        var cohere = Model("cohere-transcribe-v1-int8");

        LocalRecognizerConfig.LanguageFor(cohere, ["th", "ja"]).ShouldBe("ja");
        // Whisper knows Thai; Cohere doesn't, so it must not be handed "th".
        LocalRecognizerConfig.LanguageFor(cohere, ["th"]).ShouldBe(LocalRecognizerConfig.COHERE_DEFAULT_LANGUAGE);
    }

    [Test]
    public void LanguageFor_Parakeet_ShouldIgnoreCodes()
    {
        LocalRecognizerConfig.LanguageFor(Model("parakeet-tdt-0.6b-v3-int8"), ["fr"]).ShouldBe("");
    }

    [Test]
    public void Threads_ShouldBeBetweenOneAndFourCores()
    {
        LocalRecognizerConfig.Threads.ShouldBeInRange(1, 4);
    }
}
