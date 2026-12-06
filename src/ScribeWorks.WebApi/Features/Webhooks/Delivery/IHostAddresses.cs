using System.Net;

namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// Looks a host name up (contract H7). Its own seam so tests can say what a name resolves to.
public interface IHostAddresses
{
    Task<IPAddress[]> ResolveAsync(string host);
}
