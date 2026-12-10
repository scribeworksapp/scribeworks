using System.Buffers.Text;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using System.Web;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.VoiceProfiles.Enrolment;
using ScribeWorks.WebApi.Infrastructure.Mcp;
using ScribeWorks.WebApi.Tests.Speakers;
using ScribeWorks.WebApi.Tests.VoiceProfiles.Kit;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles;

// The base fixture for voice API tests: the speakers fixture plus VoiceKit as Voice, and the three voice fakes at the boundary
// (the embedder, the analyser and the enrolment audio), so no test needs the model or ffmpeg. The app gets its own voice key
// folder, so tests pass on both providers. The MCP gateway header is set so a test can show the phone route refuses it.
public abstract class VoiceApiFixture : SpeakersApiFixture
{
    protected const string GATEWAY_HEADER = "x-gateway-email";

    private VoiceKit? _voice;

    protected VoiceKit Voice => _voice ??= new VoiceKit(Factory.Services);

    protected FakeVoiceEmbedder Embedder { get; } = new();

    protected FakeEnrolmentAnalyser Analyser { get; } = new();

    protected override Dictionary<string, string?> ExtraConfig
    {
        get
        {
            var config = new Dictionary<string, string?>(base.ExtraConfig) { [McpGatewaySettings.EmailHeaderKey] = GATEWAY_HEADER };
            foreach (var (key, value) in VoiceKit.KeysConfig(DbPath))
            {
                config[key] = value;
            }

            return config;
        }
    }

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        base.ConfigureTestServices?.Invoke(services);
        services.AddSingleton<IVoiceEmbedder>(Embedder);
        services.AddSingleton<IEnrolmentAnalyser>(Analyser);
        services.AddSingleton<IEnrolmentAudio>(new FakeEnrolmentAudio());
    };

    // A phone signed in as the person (approved first), through the public mint and exchange. Its bearer is the device secret.
    protected async Task<HttpClient> PhoneClientAsync(string email, string deviceName = "Pixel 9")
    {
        using var person = ClientFor(await TestUsers.ApprovedAsync(email));
        var verifier = Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(32));
        var challenge = Base64Url.EncodeToString(SHA256.HashData(Encoding.ASCII.GetBytes(verifier)));
        var minted = await person.PostAsJsonAsync("/api/auth/device-sessions/codes", new { challenge, state = "Zm9vYmFyYmF6cXV4", deviceName });
        minted.EnsureSuccessStatusCode();
        var url = new Uri((await minted.Content.ReadFromJsonAsync<JsonNode>())!["openAppUrl"]!.GetValue<string>());
        var code = HttpUtility.ParseQueryString(url.Query)["code"];
        var exchanged = await AnonymousClient.PostAsJsonAsync("/api/auth/device-sessions/exchange", new { code, verifier });
        exchanged.EnsureSuccessStatusCode();
        var secret = (await exchanged.Content.ReadFromJsonAsync<JsonNode>())!["secret"]!.GetValue<string>();
        var phone = Factory.CreateClient();
        phone.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", secret);
        return phone;
    }
}
