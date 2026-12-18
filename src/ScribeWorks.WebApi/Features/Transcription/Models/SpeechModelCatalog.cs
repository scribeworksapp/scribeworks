namespace ScribeWorks.WebApi.Features.Transcription.Models;

// The speech models the server can run itself (K1). Each file is pinned to a Hugging Face revision, with the size and sha256 that
// the Hugging Face API reports for that revision, so a download is checked file by file before it is used. The order is the order
// the admin page and the phone show them in.
public static class SpeechModelCatalog
{
    public static IReadOnlyList<LocalSpeechModel> All { get; } =
    [
        new(
            "whisper-large-v3-turbo-int8",
            "Whisper large-v3-turbo · int8",
            SpeechEngineKind.Whisper,
            ["en", "zh", "de", "es", "ru", "ko", "fr", "ja", "pt", "tr", "pl", "ca", "nl", "ar", "sv", "it", "id", "hi", "fi", "vi", "he", "uk", "el", "ms", "cs", "ro", "da", "hu", "ta", "no", "th", "ur", "hr", "bg", "lt", "la", "mi", "ml", "cy", "sk", "te", "fa", "lv", "bn", "sr", "az", "sl", "kn", "et", "mk", "br", "eu", "is", "hy", "ne", "mn", "bs", "kk", "sq", "sw", "gl", "mr", "pa", "si", "km", "sn", "yo", "so", "af", "oc", "ka", "be", "tg", "sd", "gu", "am", "yi", "lo", "uz", "fo", "ht", "ps", "tk", "nn", "mt", "sa", "lb", "my", "bo", "tl", "mg", "as", "tt", "haw", "ln", "ha", "ba", "jw", "su", "yue"],
            "99 languages",
            "csukuangfj/sherpa-onnx-whisper-turbo",
            "2ca6ff69fc878651b770880507669577ac41c2ff",
            [
                new(
                    "turbo-encoder.int8.onnx",
                    "https://huggingface.co/csukuangfj/sherpa-onnx-whisper-turbo/resolve/2ca6ff69fc878651b770880507669577ac41c2ff/turbo-encoder.int8.onnx",
                    674716297,
                    "b02dcdf54f348741e93fe732b67d933c8dcb6735655f710640143081db38878b"),
                new(
                    "turbo-decoder.int8.onnx",
                    "https://huggingface.co/csukuangfj/sherpa-onnx-whisper-turbo/resolve/2ca6ff69fc878651b770880507669577ac41c2ff/turbo-decoder.int8.onnx",
                    361080764,
                    "20accd02388482eb3a46bd615631adfdc85e1eb2c7db9ea3f02a40ffe6b81547"),
                new(
                    "turbo-tokens.txt",
                    "https://huggingface.co/csukuangfj/sherpa-onnx-whisper-turbo/resolve/2ca6ff69fc878651b770880507669577ac41c2ff/turbo-tokens.txt",
                    816730,
                    "b34b360dbb493e781e479794586d661700670d65564001f23024971d1f2fa126"),
            ],
            // TODO: the measured peak memory plus headroom from the spike replaces this guess from the mock-ups (2.5 GB).
            MinMemoryBytes: 2_500_000_000L),
        new(
            "cohere-transcribe-v1-int8",
            "Cohere Transcribe · int8",
            SpeechEngineKind.CohereTranscribe,
            ["en", "fr", "de", "it", "es", "pt", "el", "nl", "pl", "zh", "ja", "ko", "vi", "ar"],
            "14 languages",
            "csukuangfj2/sherpa-onnx-cohere-transcribe-14-lang-int8-2026-04-01",
            "156a470cf08eefe706a0004f3c52d9ee567ca7a0",
            [
                new(
                    "encoder.int8.onnx",
                    "https://huggingface.co/csukuangfj2/sherpa-onnx-cohere-transcribe-14-lang-int8-2026-04-01/resolve/156a470cf08eefe706a0004f3c52d9ee567ca7a0/encoder.int8.onnx",
                    3090822,
                    "cf704f8cfa90e3f0a76f9ffc05998bdf00ba9ae983192c14a85a3a5eb008b367"),
                new(
                    "encoder.int8.onnx.data",
                    "https://huggingface.co/csukuangfj2/sherpa-onnx-cohere-transcribe-14-lang-int8-2026-04-01/resolve/156a470cf08eefe706a0004f3c52d9ee567ca7a0/encoder.int8.onnx.data",
                    2731503072,
                    "bcf1b7148c8518ae52df1ad2d2fc2b4e89261ea23e6c874eef1d9f55bcbaa4a3"),
                new(
                    "decoder.int8.onnx",
                    "https://huggingface.co/csukuangfj2/sherpa-onnx-cohere-transcribe-14-lang-int8-2026-04-01/resolve/156a470cf08eefe706a0004f3c52d9ee567ca7a0/decoder.int8.onnx",
                    153250705,
                    "8372ca6c8ff4db8b916ca3592f5c757a715e691b9edec751ba19b29fc854baf9"),
                new(
                    "tokens.txt",
                    "https://huggingface.co/csukuangfj2/sherpa-onnx-cohere-transcribe-14-lang-int8-2026-04-01/resolve/156a470cf08eefe706a0004f3c52d9ee567ca7a0/tokens.txt",
                    207437,
                    "013ede043ae2480e3a9205cc34550d9686100cc682bacc90f702facdfbb93035"),
            ],
            // TODO: the measured peak memory plus headroom from the spike replaces this guess from the mock-ups (4 GB).
            MinMemoryBytes: 4_000_000_000L),
        new(
            "parakeet-tdt-0.6b-v3-int8",
            "Parakeet TDT 0.6B v3 · int8",
            SpeechEngineKind.Transducer,
            ["bg", "hr", "cs", "da", "nl", "en", "et", "fi", "fr", "de", "el", "hu", "it", "lv", "lt", "mt", "pl", "pt", "ro", "sk", "sl", "es", "sv", "ru", "uk"],
            "25 European languages",
            "csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8",
            "ed5d745623472f97cfc2e6c2916ee248798fc5a8",
            [
                new(
                    "encoder.int8.onnx",
                    "https://huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8/resolve/ed5d745623472f97cfc2e6c2916ee248798fc5a8/encoder.int8.onnx",
                    652282294,
                    "1afbe69c1ffdabee94755f42e4daf1d93549131a3da11356bda84fcef0f2c479"),
                new(
                    "decoder.int8.onnx",
                    "https://huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8/resolve/ed5d745623472f97cfc2e6c2916ee248798fc5a8/decoder.int8.onnx",
                    11845274,
                    "0222a86147299d4dee90edf95b6d13827edb42ad8b7c9cf0b2582f030937c0b5"),
                new(
                    "joiner.int8.onnx",
                    "https://huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8/resolve/ed5d745623472f97cfc2e6c2916ee248798fc5a8/joiner.int8.onnx",
                    6355277,
                    "cbd02f3696e9944970111fb439d9c3fd365a80374565f13f2b9c7007d253fc98"),
                new(
                    "tokens.txt",
                    "https://huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8/resolve/ed5d745623472f97cfc2e6c2916ee248798fc5a8/tokens.txt",
                    93939,
                    "d58544679ea4bc6ac563d1f545eb7d474bd6cfa467f0a6e2c1dc1c7d37e3c35d"),
            ],
            // TODO: the measured peak memory plus headroom from the spike replaces this guess from the mock-ups (1.2 GB).
            MinMemoryBytes: 1_200_000_000L),
        new(
            "whisper-large-v3-int8",
            "Whisper large-v3 · int8",
            SpeechEngineKind.Whisper,
            ["en", "zh", "de", "es", "ru", "ko", "fr", "ja", "pt", "tr", "pl", "ca", "nl", "ar", "sv", "it", "id", "hi", "fi", "vi", "he", "uk", "el", "ms", "cs", "ro", "da", "hu", "ta", "no", "th", "ur", "hr", "bg", "lt", "la", "mi", "ml", "cy", "sk", "te", "fa", "lv", "bn", "sr", "az", "sl", "kn", "et", "mk", "br", "eu", "is", "hy", "ne", "mn", "bs", "kk", "sq", "sw", "gl", "mr", "pa", "si", "km", "sn", "yo", "so", "af", "oc", "ka", "be", "tg", "sd", "gu", "am", "yi", "lo", "uz", "fo", "ht", "ps", "tk", "nn", "mt", "sa", "lb", "my", "bo", "tl", "mg", "as", "tt", "haw", "ln", "ha", "ba", "jw", "su", "yue"],
            "99 languages",
            "csukuangfj/sherpa-onnx-whisper-large-v3",
            "2a6507094dd6020d939d78e3f1834a1d06267fca",
            [
                new(
                    "large-v3-encoder.int8.onnx",
                    "https://huggingface.co/csukuangfj/sherpa-onnx-whisper-large-v3/resolve/2a6507094dd6020d939d78e3f1834a1d06267fca/large-v3-encoder.int8.onnx",
                    766671985,
                    "d531cf17248acc43e8c09b472a0877055e770877857a5332fc1304b36534ec85"),
                new(
                    "large-v3-decoder.int8.onnx",
                    "https://huggingface.co/csukuangfj/sherpa-onnx-whisper-large-v3/resolve/2a6507094dd6020d939d78e3f1834a1d06267fca/large-v3-decoder.int8.onnx",
                    1008265203,
                    "ebc6bfd88e162a46cb3edee8a7e727e1dcbc65cabecb19e2573695e4d495e1af"),
                new(
                    "large-v3-tokens.txt",
                    "https://huggingface.co/csukuangfj/sherpa-onnx-whisper-large-v3/resolve/2a6507094dd6020d939d78e3f1834a1d06267fca/large-v3-tokens.txt",
                    816730,
                    "b34b360dbb493e781e479794586d661700670d65564001f23024971d1f2fa126"),
            ],
            // TODO: the measured peak memory plus headroom from the spike replaces this guess from the mock-ups (3.5 GB).
            MinMemoryBytes: 3_500_000_000L),
    ];

    public static LocalSpeechModel? Find(string id) => All.FirstOrDefault(m => m.Id == id);
}
