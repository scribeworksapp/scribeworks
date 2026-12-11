using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Speakers;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.VoiceProfiles.Matching;
using ScribeWorks.WebApi.Tests.Speakers;
using ScribeWorks.WebApi.Tests.VoiceProfiles.Kit;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles;

// The speaker job's fixture with voices: the real saving step (so the cluster to Number map is real), a scripted voice reader,
// VoiceKit as Voice, and a voice key folder on the Postgres tier. A class that wants to see the calls matching gets sets
// UseRecordingMatching; by default the app's own matching runs.
public abstract class VoiceJobsFixture : SpeakerJobsFixture
{
    private VoiceKit? _voice;

    protected override bool UseFakeSpeakerResults => false;

    protected virtual bool UseRecordingMatching => false;

    protected VoiceKit Voice => _voice ??= new VoiceKit(Factory.Services);

    protected FakeSpeakerVoiceReader VoiceReader { get; } = new();

    protected RecordingOwnerVoiceMatching Matching { get; } = new();

    protected override Dictionary<string, string?> ExtraConfig
    {
        get
        {
            var config = new Dictionary<string, string?>(base.ExtraConfig);
            foreach (var (key, value) in VoiceKit.KeysConfig(DbPath))
            {
                config[key] = value;
            }

            return config;
        }
    }

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        base.ConfigureTestServices!(services);
        services.AddSingleton<ISpeakerVoiceReader>(VoiceReader);
        if (UseRecordingMatching)
        {
            services.AddSingleton<IOwnerVoiceMatching>(Matching);
        }
    };
}
