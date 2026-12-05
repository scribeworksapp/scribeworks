namespace ScribeWorks.WebApi.Features.DeviceSessions.Views;

// GET /api/auth/device-sessions (device-sessions.json): the person's live sessions, newest first.
public sealed record DeviceSessionsView(IReadOnlyList<PhoneRow> Devices);
