using Microsoft.IdentityModel.Tokens;

namespace ScribeWorks.WebApi.Infrastructure.Identity.Proxy;

public sealed record ProxyKeySet(IReadOnlyList<SecurityKey> Keys, string Issuer);
