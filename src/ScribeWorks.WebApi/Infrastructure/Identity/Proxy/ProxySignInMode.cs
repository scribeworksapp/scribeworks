namespace ScribeWorks.WebApi.Infrastructure.Identity.Proxy;

// Which identity proxy sign-in ProxySignInSettings switched on: off, a signed token from the proxy, or the proxy's plain header.
public enum ProxySignInMode
{
    Off,
    Token,
    Header,
}
