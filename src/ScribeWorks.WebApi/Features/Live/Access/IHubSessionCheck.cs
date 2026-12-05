using System.Security.Claims;

namespace ScribeWorks.WebApi.Features.Live.Access;

// Whether a hub connection's caller may still be connected (contract L3), read fresh from the store: their person exists and
// is not rejected, and the device session the connection was opened with, if any, is live.
public interface IHubSessionCheck
{
    Task<bool> AllowsAsync(ClaimsPrincipal caller);
}
