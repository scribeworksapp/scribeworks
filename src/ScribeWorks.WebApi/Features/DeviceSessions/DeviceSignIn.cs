using System.Net;
using System.Text.RegularExpressions;
using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.DeviceSessions.Data;
using ScribeWorks.WebApi.Features.DeviceSessions.Views;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;
using ScribeWorks.WebApi.Infrastructure.Identity.Entra;

namespace ScribeWorks.WebApi.Features.DeviceSessions;

// A phone's sign-in and its signed-in devices (C4): the confirm page mints a code from the cookie session, the app exchanges
// it with its PKCE verifier for a device session, and the person lists and ends their devices. Errors are the contract's
// { "error": "<code>" }.
[RegisterPerRequest]
public sealed partial class DeviceSignIn(
    IDeviceSessions sessions,
    IUserAccounts accounts,
    ICurrentUser currentUser,
    ExchangeLimiter limiter,
    IConfiguration configuration,
    EntraProxySettings entraProxy)
{
    public const string PUBLIC_URL_SETTING = "SCRIBEWORKS_PUBLIC_URL";

    public const string REDIRECT = "scribeworks://signed-in";

    public const string INVALID_REQUEST = "invalid_request";

    public const string SIGN_IN_EXPIRED = "sign_in_expired";

    public const string TOO_MANY_ATTEMPTS = "too_many_attempts";

    public const string NO_DEVICE_SESSION = "no_device_session";

    private const string NOT_FOUND = "not_found";

    // origin is the request's own. The issuer is SCRIBEWORKS_PUBLIC_URL, or an extra public URL when the request's
    // host is that one, and the request's own origin only when neither is set.
    public async Task<DeviceSignInCodeView> MintAsync(DeviceSignInCodeRequest request, string origin)
    {
        var challenge = Required(request.Challenge, ChallengePattern());
        var state = Required(request.State, StatePattern());
        var deviceName = request.DeviceName?.Trim();
        if (string.IsNullOrEmpty(deviceName) || deviceName.Length > DeviceSession.DEVICE_NAME_MAX || deviceName.Contains('\0'))
        {
            throw new BadRequestException(INVALID_REQUEST);
        }
        var user = await accounts.FindAsync(currentUser.Id!.Value) ?? throw new NotFoundException(NOT_FOUND);
        var code = await sessions.MintCodeAsync(user.Id, deviceName, challenge);
        var issuer = PublicOrigins.Issuer(configuration, origin);
        var openAppUrl = $"{REDIRECT}?code={code}&state={state}&iss={Uri.EscapeDataString(issuer)}";
        if (entraProxy.IsConfigured)
        {
            openAppUrl +=
                $"&entra_tenant={Uri.EscapeDataString(entraProxy.TenantId!.Value.ToString())}"
                + $"&entra_client={Uri.EscapeDataString(entraProxy.ClientId!.Value.ToString())}"
                + $"&entra_scope={Uri.EscapeDataString(entraProxy.Scope!)}";
        }
        return new DeviceSignInCodeView(openAppUrl);
    }

    public async Task<DeviceSessionExchangeView> ExchangeAsync(DeviceSessionExchangeRequest request, IPAddress? remoteAddress)
    {
        if (!limiter.TryAcquire(remoteAddress))
        {
            throw new TooManyRequestsException(TOO_MANY_ATTEMPTS);
        }
        var redeemed = request.Code == null ? null : await sessions.RedeemCodeAsync(request.Code, request.Verifier ?? "");
        if (redeemed is not { } signedIn)
        {
            throw new BadRequestException(SIGN_IN_EXPIRED);
        }
        var user = await accounts.FindAsync(signedIn.UserId) ?? throw new BadRequestException(SIGN_IN_EXPIRED);
        var (session, secret) = await sessions.CreateAsync(user.Id, signedIn.DeviceName);
        return new DeviceSessionExchangeView(DeviceRow.From(session, session.Id), secret, MeView.From(user));
    }

    public async Task<DeviceSessionsView> ListAsync(Guid? callerSessionId)
        => new(await sessions.ListPhonesAsync(currentUser.Id!.Value, callerSessionId));

    // Another person's id answers exactly as an unknown or ended one.
    public async Task EndAsync(Guid id, Guid? callerSessionId)
    {
        var rows = await sessions.ListRowsAsync(currentUser.Id!.Value);
        var reason = callerSessionId == null ? DeviceSessionEndReason.WebSignOut : DeviceSessionEndReason.AppSignOut;
        // False means another call ended it between the read above and now: an ended id is 404.
        if (!rows.Any(r => r.Id == id) || !await sessions.EndAsync(id, reason))
        {
            throw new NotFoundException(NOT_FOUND);
        }
    }

    // The app signing itself out: a cookie caller has no device session.
    public async Task EndCurrentAsync(Guid? callerSessionId)
    {
        if (callerSessionId == null)
        {
            throw new NotFoundException(NO_DEVICE_SESSION);
        }
        await sessions.EndAsync(callerSessionId.Value, DeviceSessionEndReason.AppSignOut);
    }

    private static string Required(string? value, Regex pattern)
        => value != null && pattern.IsMatch(value) ? value : throw new BadRequestException(INVALID_REQUEST);

    [GeneratedRegex(@"^[A-Za-z0-9_-]{43}\z")]
    private static partial Regex ChallengePattern();

    [GeneratedRegex(@"^[A-Za-z0-9_-]{16,128}\z")]
    private static partial Regex StatePattern();
}
