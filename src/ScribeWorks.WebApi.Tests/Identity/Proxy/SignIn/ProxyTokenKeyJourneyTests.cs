using System.Net;
using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy.Token;
using ScribeWorks.WebApi.Tests.Dtos;
using ScribeWorks.WebApi.Tests.Identity.Proxy.Kit;
using ScribeWorks.WebApi.Tests.Identity.Proxy.Kit.Token;

namespace ScribeWorks.WebApi.Tests.Identity.Proxy.SignIn;

[TestFixture]
public class ProxyTokenKeyJourneyTests : ProxyApiFixture
{
    private readonly RecordingProxyTokenVerifier _verifier = new();

    private readonly TestProxySigningKeys _keys = new();

    protected override ProxySignInMode ProxyMode => ProxySignInMode.Token;

    protected override bool UseFakeReader => false;

    protected override Dictionary<string, HttpMessageHandler> NamedHandlers => new() { [ProxyHttpClients.KEYS_CLIENT] = _keys };

    protected override void MoreServices(IServiceCollection services)
        => services.Replace(ServiceDescriptor.Singleton<IProxyTokenVerifier>(_verifier));

    [OneTimeTearDown]
    public void DisposeKeys() => _keys.Dispose();

    [SetUp]
    public void ResetKeys() => _keys.Reset();

    [Test]
    public async Task Journey_WhenReaderAsksForKeys_ShouldPassThemToTheVerifier()
    {
        _keys.SetDefaultKids(RecordingProxyTokenVerifier.ExpectedKid);
        var token = _keys.MintToken(RecordingProxyTokenVerifier.ExpectedKid, Clock.GetUtcNow());
        using var client = Factory.CreateClient();
        client.DefaultRequestHeaders.Add(PROXY_TOKEN_HEADER, token);

        using var me = await client.GetAsync("/api/me");

        me.StatusCode.ShouldBe(HttpStatusCode.OK);
        var keySet = _verifier.LastKeys;
        keySet.ShouldNotBeNull();
        keySet.Keys.Select(key => key.KeyId).ShouldContain(RecordingProxyTokenVerifier.ExpectedKid);
        (await me.Content.ReadFromJsonAsync<MeDto>())!.Email.ShouldBe(RecordingProxyTokenVerifier.FixedEmail);
    }

    private sealed class RecordingProxyTokenVerifier : IProxyTokenVerifier
    {
        public const string ExpectedKid = "journey-key";

        public const string FixedEmail = "journey@example.test";

        public ProxyKeySet? LastKeys { get; private set; }

        public Task<ProxyRead> VerifyAsync(string token, ProxyKeySet keys, CancellationToken ct)
        {
            LastKeys = keys;
            return Task.FromResult(new ProxyRead(new ProxyIdentity(FixedEmail, "Journey User"), []));
        }
    }
}