using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Tests.Identity.Google;

namespace ScribeWorks.WebApi.Tests.Setup;

// A host with sign-in with Google set up, for the admin setup routes (K6). One host per scenario: a fixture adds the
// configuration of its scenario in MoreConfig.
public abstract class SetupHostFixture : GoogleSignInFixture
{
    protected virtual Dictionary<string, string?> MoreConfig => [];

    protected override Dictionary<string, string?> ExtraConfig
    {
        get
        {
            var config = new Dictionary<string, string?>(base.ExtraConfig);
            foreach (var (key, value) in MoreConfig)
            {
                config[key] = value;
            }
            return config;
        }
    }

    protected Task<JsonNode> SetupAsync() => SetupRoutes.SetupAsync(Client);
}
