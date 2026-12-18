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

    // Every file is there with the size the catalog says. A file only gets its final name after its sha256 was checked, so the size
    // is enough to tell a finished file from a missing one.
    public static bool HasAllFiles(LocalSpeechModel model) => model.Files.All(f => HasFile(model, f));

    public static bool HasFile(LocalSpeechModel model, ModelFile file)
    {
        var info = new FileInfo(Path.Combine(Of(model), file.Name));
        return info.Exists && info.Length == file.Bytes;
    }
}
