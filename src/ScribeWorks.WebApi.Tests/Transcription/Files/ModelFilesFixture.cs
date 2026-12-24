using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Transcription.Files;
using ScribeWorks.WebApi.Tests.Recordings;
using ScribeWorks.WebApi.Tests.Speakers;

namespace ScribeWorks.WebApi.Tests.Transcription.Files;

// The host for the model cache tests: the real cache on a temp models folder, with Hugging Face stubbed at the "speech-models" socket
// and the live events recorded. The folder holds the files of every test of a class, so each test makes a model with an id of its own.
public abstract class ModelFilesFixture : RecordingsFixture
{
    private string? _before;

    protected string ModelsFolder { get; private set; } = null!;

    protected FakeHuggingFaceHandler HuggingFace { get; } = new();

    protected RecordingLiveEvents Live { get; } = new();

    protected override Dictionary<string, HttpMessageHandler> NamedHandlers => new() { [ModelCache.HTTP_CLIENT_NAME] = HuggingFace };

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
        services.Replace(ServiceDescriptor.Singleton<ILiveEvents>(Live));

    protected IModelCache Cache => Factory.Services.GetRequiredService<IModelCache>();

    [OneTimeSetUp]
    public void PointTheModelsFolderAtATempFolder()
    {
        ModelsFolder = Path.Combine(Path.GetTempPath(), $"speech-models-{Guid.NewGuid():N}");
        _before = Environment.GetEnvironmentVariable(SpeechModelFolder.FOLDER_SETTING);
        Environment.SetEnvironmentVariable(SpeechModelFolder.FOLDER_SETTING, ModelsFolder);
    }

    [OneTimeTearDown]
    public void RemoveTheModelsFolder()
    {
        Environment.SetEnvironmentVariable(SpeechModelFolder.FOLDER_SETTING, _before);
        if (Directory.Exists(ModelsFolder))
        {
            Directory.Delete(ModelsFolder, recursive: true);
        }
    }

    [SetUp]
    public void ClearTheStubs()
    {
        HuggingFace.Release();
        Live.Clear();
    }
}
