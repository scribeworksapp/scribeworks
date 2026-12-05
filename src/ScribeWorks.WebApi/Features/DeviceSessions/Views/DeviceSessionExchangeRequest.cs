namespace ScribeWorks.WebApi.Features.DeviceSessions.Views;

// POST /api/auth/device-sessions/exchange (exchange-request.json). Nullable for the same reason as DeviceSignInCodeRequest:
// a missing field is the service's sign_in_expired, never the framework's 400.
public sealed record DeviceSessionExchangeRequest(string? Code, string? Verifier);
