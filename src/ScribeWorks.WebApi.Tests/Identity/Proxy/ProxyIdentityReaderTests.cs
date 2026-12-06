using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy;

namespace ScribeWorks.WebApi.Tests.Identity.Proxy;

[TestFixture]
public class ProxyIdentityReaderTests
{
    [Test]
    public async Task ProxyIdentityReader_WhenPassThrough_ShouldNotCallModeReader()
    {
        var reader = new CountingReader();
        var subject = new ProxyIdentityReader(HeaderSettings(), reader, reader);

        var read = await subject.ReadAsync(RequestAt("/health"), CancellationToken.None);

        read.Identity.ShouldBeNull();
        reader.Calls.ShouldBe(0);
    }

    [Test]
    public async Task ProxyIdentityReader_WhenModeIsOff_ShouldNotCallModeReader()
    {
        var reader = new CountingReader();
        var off = new ProxySignInSettings(new ConfigurationBuilder().Build());
        var subject = new ProxyIdentityReader(off, reader, reader);

        await subject.ReadAsync(RequestAt("/api/me"), CancellationToken.None);

        reader.Calls.ShouldBe(0);
    }

    [Test]
    public async Task ProxyIdentityReader_WhenHeaderModeOutsidePassThrough_ShouldCallTheHeaderReader()
    {
        var token = new CountingReader();
        var header = new CountingReader();
        var subject = new ProxyIdentityReader(HeaderSettings(), token, header);

        var read = await subject.ReadAsync(RequestAt("/api/me"), CancellationToken.None);

        header.Calls.ShouldBe(1);
        token.Calls.ShouldBe(0);
        read.Identity!.Email.ShouldBe("a@example.com");
    }

    private static ProxySignInSettings HeaderSettings() => new(new ConfigurationBuilder()
        .AddInMemoryCollection(new Dictionary<string, string?> { [ProxySignInSettings.EMAIL_HEADER_KEY] = "X-Email" }).Build());

    private static HttpRequest RequestAt(string path) => new DefaultHttpContext { Request = { Path = path } }.Request;

    private sealed class CountingReader : IProxyTokenReader, IProxyHeaderReader
    {
        public int Calls { get; private set; }

        public Task<ProxyRead> ReadAsync(HttpRequest request, CancellationToken ct)
        {
            Calls++;
            return Task.FromResult(new ProxyRead(new ProxyIdentity("a@example.com", null), []));
        }
    }
}
