using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Transcription.Data;
using ScribeWorks.WebApi.Features.Transcription.Files;
using ScribeWorks.WebApi.Features.Transcription.Models;
using ScribeWorks.WebApi.Tests.Transcription.Fakes;

namespace ScribeWorks.WebApi.Tests.Transcription.Files;

[TestFixture]
public sealed class ModelCacheRemoveTests : ModelFilesFixture
{
    [Test]
    public async Task Remove_WhenNothingRunsTheModel_ShouldDeleteItsFiles()
    {
        var fake = FakeSpeechModel.Make(1000, 2000);
        HuggingFace.Serve(fake);
        await Cache.EnsureLocalAsync(fake.Model, null, CancellationToken.None);

        await Cache.RemoveAsync(fake.Model, CancellationToken.None);

        Directory.Exists(Path.Combine(ModelsFolder, fake.Model.Id)).ShouldBeFalse();
        (await Cache.PlaceAsync(fake.Model, CancellationToken.None)).ShouldBe(ModelPlace.NotDownloaded);
    }

    [Test]
    public async Task Remove_WhileARecordingRunsTheModel_ShouldRefuseAndKeepTheFiles()
    {
        var fake = FakeSpeechModel.Make(1000);
        HuggingFace.Serve(fake);
        await Cache.EnsureLocalAsync(fake.Model, null, CancellationToken.None);
        var id = await CreateAsync(Client, NewRequest("remove-in-use"));
        await SetStateAsync(id, TranscribeState.Running, SpeechModelRef.Local(fake.Model.Id).ToString());

        var refused = await Should.ThrowAsync<ModelInUseException>(async () => await Cache.RemoveAsync(fake.Model, CancellationToken.None));

        refused.ModelId.ShouldBe(fake.Model.Id);
        (await Cache.PlaceAsync(fake.Model, CancellationToken.None)).ShouldBe(ModelPlace.OnInstance);

        // Once the run is over the model can go.
        await SetStateAsync(id, TranscribeState.Done, SpeechModelRef.Local(fake.Model.Id).ToString());
        await Cache.RemoveAsync(fake.Model, CancellationToken.None);
        (await Cache.PlaceAsync(fake.Model, CancellationToken.None)).ShouldBe(ModelPlace.NotDownloaded);
    }

    [Test]
    public async Task Remove_WhileARecordingRunsAnotherModel_ShouldDeleteTheFiles()
    {
        var fake = FakeSpeechModel.Make(1000);
        HuggingFace.Serve(fake);
        await Cache.EnsureLocalAsync(fake.Model, null, CancellationToken.None);
        var id = await CreateAsync(Client, NewRequest("remove-other"));
        await SetStateAsync(id, TranscribeState.Running, SpeechModelRef.Local("some-other-model").ToString());

        await Cache.RemoveAsync(fake.Model, CancellationToken.None);

        (await Cache.PlaceAsync(fake.Model, CancellationToken.None)).ShouldBe(ModelPlace.NotDownloaded);
    }

    [Test]
    public async Task Remove_WhenARecordingStartsWhileItWaits_ShouldRefuseAndKeepTheFiles()
    {
        var fake = FakeSpeechModel.Make(1000);
        HuggingFace.Serve(fake);
        await Cache.EnsureLocalAsync(fake.Model, null, CancellationToken.None);
        var id = await CreateAsync(Client, NewRequest("remove-started-meanwhile"));
        Task removing;
        await using (new FileStream(Path.Combine(ModelsFolder, fake.Model.Id + ".lock"), FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None))
        {
            removing = Cache.RemoveAsync(fake.Model, CancellationToken.None);
            await SetStateAsync(id, TranscribeState.Running, SpeechModelRef.Local(fake.Model.Id).ToString());
        }

        // The lock file is polled on the fake clock, and how soon the removal gets to its first wait depends on the database.
        var moving = Task.Run(async () =>
        {
            while (!removing.IsCompleted)
            {
                Clock.Advance(TimeSpan.FromSeconds(2));
                await Task.Yield();
            }
        });
        await Should.ThrowAsync<ModelInUseException>(async () => await Within.SecondsAsync(removing));
        await moving;
        (await Cache.PlaceAsync(fake.Model, CancellationToken.None)).ShouldBe(ModelPlace.OnInstance);
    }

    private async Task SetStateAsync(Guid id, TranscribeState state, string model)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var lease = Clock.GetUtcNow().AddHours(1);
        await db.Recordings.Where(r => r.Id == id).ExecuteUpdateAsync(set => set
            .SetProperty(r => r.TranscribeState, state)
            .SetProperty(r => r.TranscribeModel, model)
            .SetProperty(r => r.TranscribeLeaseUntil, lease));
    }
}
