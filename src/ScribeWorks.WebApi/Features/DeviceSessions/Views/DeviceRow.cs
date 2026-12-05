using System.Globalization;
using ScribeWorks.WebApi.Features.DeviceSessions.Data;

namespace ScribeWorks.WebApi.Features.DeviceSessions.Views;

// One signed-in phone (C4), in device-sessions.json and exchange-response.json. The labels are formatted by the server, in
// UTC, so the SPA never builds a date. Current is true only for the bearer caller's own session.
public sealed record DeviceRow(Guid Id, string DeviceName, string SignedInLabel, string LastUsedLabel, bool Current)
{
    private const string LABEL_FORMAT = "d MMM yyyy, HH:mm";

    public static DeviceRow From(DeviceSession session, Guid? currentSessionId) => new(
        session.Id, session.DeviceName, Label(session.CreatedAt), Label(session.LastUsedAt), session.Id == currentSessionId);

    private static string Label(DateTimeOffset time) => time.UtcDateTime.ToString(LABEL_FORMAT, CultureInfo.InvariantCulture);
}
