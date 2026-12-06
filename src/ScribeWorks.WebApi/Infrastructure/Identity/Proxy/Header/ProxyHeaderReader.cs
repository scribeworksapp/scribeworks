using System.Collections.Concurrent;
using System.Net;
using Agoda.IoC.Core;
using IPNetwork = System.Net.IPNetwork;

namespace ScribeWorks.WebApi.Infrastructure.Identity.Proxy.Header;

// Plain-header mode: EmailHeader (and NameHeader) count only when the raw TCP peer (IProxyPeer) is loopback or one of
// SCRIBEWORKS_TRUSTED_PROXIES. Forwarded headers never make a peer trusted. Checks, in order: peer, header, email, name; the
// ones after the first failure are not checked. No log line or check detail carries a header value but the email and name.
[RegisterSingleton(For = typeof(IProxyHeaderReader))]
public sealed class ProxyHeaderReader(
    ProxySignInSettings settings,
    TrustedPeer trustedPeer,
    IConfiguration configuration,
    TimeProvider time,
    ILogger<ProxyHeaderReader> logger) : IProxyHeaderReader
{
    private const int MAX_WARNED_PEERS = 1024;

    private static readonly TimeSpan WARNING_INTERVAL = TimeSpan.FromMinutes(1);

    private readonly IReadOnlyList<IPNetwork> _networks = TrustedProxiesSetup.Parse(configuration[TrustedProxiesSetup.CONFIG_KEY]);

    private readonly ConcurrentDictionary<IPAddress, DateTimeOffset> _warnedPeers = new();

    public Task<ProxyRead> ReadAsync(HttpRequest request, CancellationToken ct) => Task.FromResult(Inspect(request));

    private ProxyRead Inspect(HttpRequest request)
    {
        var emailHeader = settings.EmailHeader!;
        var values = request.Headers[emailHeader];
        var peer = request.HttpContext.Features.Get<IProxyPeer>()?.RemoteAddress;

        var peerCheck = PeerCheck(peer);
        if (peerCheck.Outcome == ProxyCheckOutcome.Failed)
        {
            if (values.Count > 0)
            {
                logger.Log(
                    FirstInInterval(peer) ? LogLevel.Warning : LogLevel.Debug,
                    "Proxy sign-in ignored the {Header} header from {Peer}: not loopback or a trusted proxy.",
                    emailHeader,
                    peer);
            }
            return Failed(peerCheck, new ProxyCheck("header", ProxyCheckOutcome.NotChecked, values.Count > 0 ? $"{emailHeader} · present, ignored" : "Not in the request"));
        }

        if (values.Count == 0)
        {
            return Failed(peerCheck, new ProxyCheck("header", ProxyCheckOutcome.Failed, "Not in the request"));
        }
        if (values.Count > 1 || values[0]?.Trim() is not { Length: > 0 } raw)
        {
            logger.LogWarning("Proxy sign-in ignored the {Header} header: it was blank or sent more than once.", emailHeader);
            return Failed(peerCheck, new ProxyCheck("header", ProxyCheckOutcome.Failed, values.Count > 1 ? "Sent twice" : "Blank"));
        }
        var headerCheck = new ProxyCheck("header", ProxyCheckOutcome.Passed, $"{emailHeader} · present");

        if (ProxyEmail.Normalise(raw) is not { } email)
        {
            logger.LogWarning("Proxy sign-in ignored the {Header} header: it is not a usable email.", emailHeader);
            return Failed(peerCheck, headerCheck, new ProxyCheck("email", ProxyCheckOutcome.Failed, "Not a usable email"));
        }

        var name = settings.NameHeader is { } nameHeader
            && request.Headers[nameHeader] is { Count: 1 } nameValues
            && nameValues[0]?.Trim() is { Length: > 0 } nameText
            ? nameText
            : null;
        return new ProxyRead(
            new ProxyIdentity(email, name),
            [
                peerCheck,
                headerCheck,
                new ProxyCheck("email", ProxyCheckOutcome.Passed, email),
                new ProxyCheck("name", ProxyCheckOutcome.Passed, name is null ? "No name header, the email is used" : $"\"{name}\""),
            ]);
    }

    // The checks so far, then the rest of peer/header/email/name as not checked.
    private static ProxyRead Failed(params ProxyCheck[] done)
    {
        string[] order = ["peer", "header", "email", "name"];
        var checks = done.Concat(order.Skip(done.Length).Select(name => new ProxyCheck(name, ProxyCheckOutcome.NotChecked, "Not checked"))).ToList();
        return new ProxyRead(null, checks);
    }

    private ProxyCheck PeerCheck(IPAddress? peer)
    {
        var shown = "Unknown address";
        if (peer is not null)
        {
            shown = (peer.IsIPv4MappedToIPv6 ? peer.MapToIPv4() : peer).ToString();
        }
        if (trustedPeer.IsTrusted(peer))
        {
            return new ProxyCheck("peer", ProxyCheckOutcome.Passed, $"{shown} · a trusted proxy");
        }
        var allowed = _networks.Select(network => network.ToString()).Append("127.0.0.1");
        return new ProxyCheck("peer", ProxyCheckOutcome.Failed, $"{shown} · not in {string.Join(", ", allowed)}");
    }

    private bool FirstInInterval(IPAddress? peer)
    {
        var key = peer ?? IPAddress.None;
        var now = time.GetUtcNow();
        if (_warnedPeers.TryGetValue(key, out var last) && now - last < WARNING_INTERVAL)
        {
            return false;
        }
        if (_warnedPeers.Count >= MAX_WARNED_PEERS)
        {
            _warnedPeers.Clear();
        }
        _warnedPeers[key] = now;
        return true;
    }
}
