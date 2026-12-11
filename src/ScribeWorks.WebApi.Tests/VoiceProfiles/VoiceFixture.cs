using ScribeWorks.WebApi.Tests.Speakers;
using ScribeWorks.WebApi.Tests.VoiceProfiles.Kit;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles;

// The base fixture for voice-profile tests: SCR-5's speaker kit plus VoiceKit as Voice. On the Postgres tier the app gets a
// voice key folder of its own, so every voice test passes on both tiers. Later voice fixtures merge their own settings the same way.
public abstract class VoiceFixture : SpeakersFixture
{
    private VoiceKit? _voice;

    protected VoiceKit Voice => _voice ??= new VoiceKit(Factory.Services);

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
}
