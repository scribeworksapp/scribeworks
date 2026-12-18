using ScribeWorks.WebApi.Features.Transcription.Models;

namespace ScribeWorks.WebApi.Features.Transcription.Files;

// Where the speech models live on this instance. The folder is read each time it is asked for, like SpeakerModels, so a test or an
// operator can point it somewhere else.
public static class SpeechModelFolder
{
    public const string FOLDER_SETTING = "SCRIBEWORKS_SPEECH_MODELS_PATH";
    public const string DEFAULT_FOLDER = "/data/speech-models";

    public static string Root =>
        Environment.GetEnvironmentVariable(FOLDER_SETTING) is { Length: > 0 } folder ? folder : DEFAULT_FOLDER;

    // The folder of one model: one folder per model id.
    public static string Of(LocalSpeechModel model) => Path.Combine(Root, model.Id);

    public static bool HasAllFiles(LocalSpeechModel model) => model.Files.All(f => File.Exists(Path.Combine(Of(model), f.Name)));
}
