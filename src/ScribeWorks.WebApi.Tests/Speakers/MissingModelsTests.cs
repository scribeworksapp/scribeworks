using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Speakers;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.Speakers.Engine;

namespace ScribeWorks.WebApi.Tests.Speakers;

// A server that never fetched the speaker models: the run fails in plain words, without the path or the fix command.
[TestFixture]
public class MissingModelsTests : SpeakerJobsFixture
{
    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        base.ConfigureTestServices!(services);
        services.AddSingleton<ISpeakerDiarizer, ThrowingSpeakerDiarizer>();
    };

    [Test]
    public async Task Job_WhenTheSpeakerModelsAreMissing_ShouldBeFailedWithAGenericMessage()
    {
        var id = await CreateAsync(Client, NewRequest("job-models-missing"));
        await PutAudioAsync(Client, id, new byte[2048]);

        var read = await WaitForStateAsync(id, SpeakersState.Failed);

        read.Error.ShouldBe(SpeakerJobRunner.GENERIC_FAILURE);
    }
}
