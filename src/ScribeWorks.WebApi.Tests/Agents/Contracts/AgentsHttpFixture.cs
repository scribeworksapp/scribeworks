using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Agents.Consent;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Tests.Agents.Contracts.Doubles;
using ScribeWorks.WebApi.Tests.DeviceSessions;

namespace ScribeWorks.WebApi.Tests.Agents.Contracts;

// The app with the golden doubles in place of the agents page and the consent service, so a test sees only the HTTP surface.
public abstract class AgentsHttpFixture : DeviceSignInFixture
{
    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        services.AddScoped<IAgentsPage, GoldenAgentsPage>();
        services.AddScoped<IConsentService, GoldenConsentService>();
    };

    protected static async Task<JsonNode> JsonOf(HttpResponseMessage response) => (await response.Content.ReadFromJsonAsync<JsonNode>())!;
}
