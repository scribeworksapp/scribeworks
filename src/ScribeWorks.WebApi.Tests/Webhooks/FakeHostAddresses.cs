using System.Net;
using ScribeWorks.WebApi.Features.Webhooks.Delivery;

namespace ScribeWorks.WebApi.Tests.Webhooks;

// Fake DNS: every name resolves to one public address unless a test maps it.
public sealed class FakeHostAddresses : IHostAddresses
{
    public static readonly IPAddress PUBLIC_ADDRESS = IPAddress.Parse("93.184.216.34");

    private readonly Dictionary<string, IPAddress[]> _mapped = new(StringComparer.OrdinalIgnoreCase);

    public void Map(string host, params string[] addresses) => _mapped[host] = [.. addresses.Select(IPAddress.Parse)];

    public Task<IPAddress[]> ResolveAsync(string host) => Task.FromResult(_mapped.TryGetValue(host, out var found) ? found : [PUBLIC_ADDRESS]);
}
