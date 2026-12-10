using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.VoiceProfiles.Matching;
using ScribeWorks.WebApi.Tests.Speakers;
using ScribeWorks.WebApi.Tests.Speakers.Phone;
using ScribeWorks.WebApi.Tests.VoiceProfiles.Kit;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles;

// The phone-speakers fixture with voices: the create and replace helpers, a scripted voice reader, VoiceKit as Voice, and a voice
// key folder on the Postgres tier. UseRecordingMatching puts a call-recording matching in place of the app's own.
public abstract class VoicePhoneSpeakersFixture : PhoneSpeakersFixture
{
    private VoiceKit? _voice;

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
