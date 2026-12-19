using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ScribeWorks.WebApi.Features.Transcription.Engine;
using ScribeWorks.WebApi.Features.Transcription.Files;
using ScribeWorks.WebApi.Features.Transcription.Memory;
using ScribeWorks.WebApi.Features.Transcription.Run;
using ScribeWorks.WebApi.Tests.Speakers;
using ScribeWorks.WebApi.Tests.Transcription.Fakes;

namespace ScribeWorks.WebApi.Tests.Transcription;

// The host for every server transcription test: the speakers kit (recordings helpers, the speaker diarizer at the boundary) plus the
// speech models, model files, file transcription and server memory at the boundary. Every wave 1 server task subclasses this, so
// the tests share one kind of host. Each test starts with fresh fakes: no script, no failure, a released gate.
public abstract class TranscriptionFixture : SpeakersApiFixture
{
    protected FakeSpeechTranscribers Transcribers { get; } = new();

    protected FakeModelCache ModelFiles { get; } = new();

    protected FakeFileTranscription FileRuns { get; } = new();

    protected FakeServerMemory Memory { get; } = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        base.ConfigureTestServices!(services);
        services.Replace(ServiceDescriptor.Singleton<ISpeechTranscribers>(Transcribers));
        services.Replace(ServiceDescriptor.Singleton<IModelCache>(ModelFiles));
        services.Replace(ServiceDescriptor.Singleton<IFileTranscription>(FileRuns));
        services.Replace(ServiceDescriptor.Singleton<IServerMemory>(Memory));
    };

    [SetUp]
    public void ResetTranscriptionFakes()
    {
        Transcribers.Reset();
        ModelFiles.Reset();
        FileRuns.Reset();
        Memory.Set(null);
    }

    [TearDown]
    public void ReleaseTranscriptionGates()
    {
        Transcribers.Release();
        FileRuns.Release();
    }
}
