namespace ScribeWorks.WebApi.Features.DeviceSessions.Views;

// POST /api/auth/device-sessions/codes (code-request.json). Every field is nullable so a missing one reaches the service,
// which answers the contract's { "error": "invalid_request" }; a validation attribute would make the framework answer with
// its own problem-details 400 instead.
public sealed record DeviceSignInCodeRequest(string? Challenge, string? State, string? DeviceName);
