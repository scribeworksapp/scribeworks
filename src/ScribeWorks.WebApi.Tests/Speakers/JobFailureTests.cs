using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Speakers;
using ScribeWorks.WebApi.Features.Speakers.Data;

namespace ScribeWorks.WebApi.Tests.Speakers;

// A failure that isn't the diarizer's own: the saving step throws, and the person gets plain words, not the exception.
[TestFixture]
public class JobFailureTests : SpeakerJobsFixture
{
    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        base.ConfigureTestServices!(services);
        services.AddSingleton<ISpeakerResults, ThrowingSpeakerResults>();
    };

    [Test]
    public async Task Job_WhenResultsThrowAnyOtherException_ShouldBeFailedWithAGenericMessage()
    {
        var id = await CreateAsync(Client, NewRequest("job-results-throw"));
        await PutAudioAsync(Client, id, new byte[2048]);

        var read = await WaitForStateAsync(id, SpeakersState.Failed);

        read.Error.ShouldBe(SpeakerJobRunner.GENERIC_FAILURE);
    }
}
