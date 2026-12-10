namespace ScribeWorks.WebApi.Features.Speakers.Engine;

// Where the two models that find speakers live. The folder is read each time it is asked for, so a test or an operator can
// point it somewhere else without restarting anything that has not loaded the models yet.
public static class SpeakerModels
{
    public const string FOLDER_SETTING = "SCRIBEWORKS_MODELS_PATH";
    public const string DEFAULT_FOLDER = "/app/models";
    public const string SEGMENTATION_FILE = "segmentation.onnx";
    public const string EMBEDDING_FILE = "embedding.onnx";

    // The sha256 of embedding.onnx, as pinned in src/tools/speaker-models.sha256. A voice profile carries it, so a profile made
    // with another model is known to be stale.
    public const string EMBEDDING_SHA = "53cab20ba8f2eb2f6e2d89ecc18e88ef3222169b61b4419cbc13666744a4574b";

    public static string Folder =>
        Environment.GetEnvironmentVariable(FOLDER_SETTING) is { Length: > 0 } folder ? folder : DEFAULT_FOLDER;

    public static string SegmentationPath => Path.Combine(Folder, SEGMENTATION_FILE);

    public static string EmbeddingPath => Path.Combine(Folder, EMBEDDING_FILE);

    // Throws when a model file is missing, naming the file and the command that fetches it.
    public static void RequireFiles() => RequireFiles(Folder);

    public static void RequireFiles(string folder)
    {
        foreach (var file in new[] { SEGMENTATION_FILE, EMBEDDING_FILE })
        {
            var path = Path.Combine(folder, file);
            if (!File.Exists(path))
            {
                throw new InvalidOperationException(
                    $"The speaker model {path} is missing. Fetch the models with `src/tools/fetch-speaker-models.sh {folder}`, "
                    + $"or set {FOLDER_SETTING} to the folder that holds {SEGMENTATION_FILE} and {EMBEDDING_FILE}.");
            }
        }
    }
}
