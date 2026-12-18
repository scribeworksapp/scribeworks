using ScribeWorks.WebApi.Features.Transcription;
using ScribeWorks.WebApi.Features.Transcription.Engine;
using ScribeWorks.WebApi.Features.Transcription.Files;
using ScribeWorks.WebApi.Features.Transcription.Models;
using ScribeWorks.WebApi.Tests.Transcription.Fakes;

namespace ScribeWorks.WebApi.Tests.Transcription.Seams;

// The fakes do what K9 says, so a wave 1 test can lean on them.
[TestFixture]
public class FakesTests
{
    private static readonly SpeechModelRef Local = SpeechModelRef.Local("whisper-large-v3-turbo-int8");

    [Test]
    public async Task FakeSpeechTranscribers_ShouldReturnTheScriptedTextPerPhraseInOrder()
    {
        var fake = new FakeSpeechTranscribers();
        fake.Script("first words", "second words");
        await using var session = await fake.OpenAsync(Local, CancellationToken.None);

        (await session.TranscribeAsync(new float[16_000], ["en"], CancellationToken.None)).ShouldBe(new PhraseText("first words", "en"));
        (await session.TranscribeAsync(new float[32_000], ["en"], CancellationToken.None)).Text.ShouldBe("second words");
        (await session.TranscribeAsync(new float[16_000], ["en"], CancellationToken.None)).Text.ShouldBe("phrase 2");

        fake.Opened.ShouldBe([Local]);
        fake.Calls.Select(c => c.SampleCount).ShouldBe([16_000, 32_000, 16_000]);
        session.Usage.AudioMs.ShouldBe(4_000);
    }

    [Test]
    public async Task FakeSpeechTranscribers_WhileHeld_ShouldStopAtTheGateUntilReleased()
    {
        var fake = new FakeSpeechTranscribers();
        fake.Hold();
        await using var session = await fake.OpenAsync(Local, CancellationToken.None);

        var running = session.TranscribeAsync(new float[16_000], [], CancellationToken.None);
        await Within.SecondsAsync(fake.WhenHeld);
        running.IsCompleted.ShouldBeFalse();

        fake.Release();
        (await Within.SecondsAsync(running)).Text.ShouldBe("phrase 0");
    }

    [Test]
    public async Task FakeSpeechTranscribers_WithAScriptedFailure_ShouldThrowItFromThePhrase()
    {
        var fake = new FakeSpeechTranscribers();
        fake.ScriptFailure(new TranscriptionFailedException("The model ran out of memory.", retryable: false));
        await using var session = await fake.OpenAsync(Local, CancellationToken.None);

        var thrown = await Should.ThrowAsync<TranscriptionFailedException>(session.TranscribeAsync(new float[16_000], [], CancellationToken.None));

        (thrown.Reason, thrown.Retryable).ShouldBe(("The model ran out of memory.", false));
    }

    [Test]
    public async Task FakeSpeechTranscribers_Unavailable_ShouldThrowWhenOpened()
    {
        var fake = new FakeSpeechTranscribers();
        fake.ScriptUnavailable("not here");

        (await Should.ThrowAsync<SpeechModelUnavailableException>(async () => await fake.OpenAsync(Local, CancellationToken.None))).Message.ShouldBe("not here");
    }

    [Test]
    public async Task SpeechTranscribers_ShouldSendALocalRefToTheLocalHalfAndACloudRefToTheCloudHalf()
    {
        var real = new SpeechTranscribers(new LocalSpeechSessions(new FakeModelCache()), new CloudHalfStub());

        (await Should.ThrowAsync<SpeechModelUnavailableException>(async () => await real.OpenAsync(Local, CancellationToken.None))).Message.ShouldContain("local speech model");
        (await Should.ThrowAsync<SpeechModelUnavailableException>(async () => await real.OpenAsync(SpeechModelRef.Cloud(Guid.NewGuid(), "openai/whisper-1"), CancellationToken.None)))
            .Message.ShouldContain("cloud speech model");
    }

    [Test]
    public async Task FakeModelCache_ShouldKeepPlacesAndRefuseToRemoveAModelInUse()
    {
        var fake = new FakeModelCache();
        var model = SpeechModelCatalog.All[0];
        (await fake.PlaceAsync(model, CancellationToken.None)).ShouldBe(ModelPlace.NotDownloaded);

        await fake.EnsureLocalAsync(model, null, CancellationToken.None);
        (await fake.PlaceAsync(model, CancellationToken.None)).ShouldBe(ModelPlace.OnInstance);

        fake.MarkInUse(model.Id);
        await Should.ThrowAsync<ModelInUseException>(async () => await fake.RemoveAsync(model, CancellationToken.None));

        fake.Reset();
        await fake.RemoveAsync(model, CancellationToken.None);
        fake.Removed.ShouldBe([model.Id]);
    }

    [Test]
    public async Task FakeFileTranscription_ShouldReportProgressHoldAndFailAsScripted()
    {
        var fake = new FakeFileTranscription();
        var steps = new List<int>();
        fake.ScriptProgress(10, 60);
        fake.Hold();

        var running = fake.RunAsync("a.m4a", Local, null, new Progress<int>(steps.Add), CancellationToken.None);
        await Within.SecondsAsync(fake.WhenHeld);
        fake.Release();
        var transcript = await Within.SecondsAsync(running);

        transcript.Lines.Single().Text.ShouldBe("fake transcript");
        fake.Calls.Single().AudioPath.ShouldBe("a.m4a");

        fake.ScriptFailure(new TranscriptionFailedException("bad audio", retryable: true));
        (await Should.ThrowAsync<TranscriptionFailedException>(fake.RunAsync("a.m4a", Local, null, new Progress<int>(), CancellationToken.None))).Retryable.ShouldBeTrue();
    }

    [Test]
    public async Task ModelCache_StandIn_ShouldReadTheFolderOnly()
    {
        var model = SpeechModelCatalog.All[2];
        var folder = Path.Combine(Path.GetTempPath(), $"speech-models-{Guid.NewGuid():N}");
        var before = Environment.GetEnvironmentVariable(SpeechModelFolder.FOLDER_SETTING);
        Environment.SetEnvironmentVariable(SpeechModelFolder.FOLDER_SETTING, folder);
        try
        {
            var cache = new ModelCache();
            (await cache.PlaceAsync(model, CancellationToken.None)).ShouldBe(ModelPlace.NotDownloaded);
            await Should.ThrowAsync<SpeechModelUnavailableException>(async () => await cache.EnsureLocalAsync(model, null, CancellationToken.None));

            Directory.CreateDirectory(Path.Combine(folder, model.Id));
            foreach (var file in model.Files)
            {
                await File.WriteAllTextAsync(Path.Combine(folder, model.Id, file.Name), "x");
            }

            (await cache.PlaceAsync(model, CancellationToken.None)).ShouldBe(ModelPlace.OnInstance);
            (await cache.EnsureLocalAsync(model, null, CancellationToken.None)).ShouldBe(Path.Combine(folder, model.Id));
        }
        finally
        {
            Environment.SetEnvironmentVariable(SpeechModelFolder.FOLDER_SETTING, before);
            if (Directory.Exists(folder))
            {
                Directory.Delete(folder, recursive: true);
            }
        }
    }

    private sealed class CloudHalfStub : ICloudSpeechSessions
    {
        public Task<ISpeechSession> OpenAsync(SpeechModelRef model, CancellationToken cancellationToken)
            => throw new SpeechModelUnavailableException($"The cloud speech model {model} is not here.");
    }
}
