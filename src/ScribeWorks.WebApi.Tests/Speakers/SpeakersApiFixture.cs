using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Speakers;
using ScribeWorks.WebApi.Features.Speakers.Engine;

namespace ScribeWorks.WebApi.Tests.Speakers;

// The speakers kit plus the engine at the boundary: the app runs with FakeSpeakerDiarizer in place of the real engine. A test
// class that wants FakeSpeakerResults in place of the real saving step overrides UseFakeSpeakerResults.
public abstract class SpeakersApiFixture : SpeakersFixture
{
    protected FakeSpeakerDiarizer Diarizer { get; } = new();

    protected FakeSpeakerResults Results { get; } = new();

    protected virtual bool UseFakeSpeakerResults => false;

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        services.AddSingleton<ISpeakerDiarizer>(Diarizer);
        if (UseFakeSpeakerResults)
        {
            services.AddSingleton<ISpeakerResults>(Results);
        }
    };
}
