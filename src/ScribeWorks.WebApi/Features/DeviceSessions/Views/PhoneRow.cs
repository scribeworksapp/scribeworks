namespace ScribeWorks.WebApi.Features.DeviceSessions.Views;

// One signed-in phone in the web Settings list (C4, device-sessions.json only): the DeviceRow fields plus what the phone has
// sent. Sources are the labels of the source kinds it has recordings from, in source order; Recordings counts only
// recordings that are not deleted. Both come from the recordings the person's phone name uploaded.
public sealed record PhoneRow(
    Guid Id,
    string DeviceName,
    string SignedInLabel,
    string LastUsedLabel,
    bool Current,
    IReadOnlyList<string> Sources,
    int Recordings)
{
    public static PhoneRow From(DeviceRow row, IReadOnlyList<string> sources, int recordings)
        => new(row.Id, row.DeviceName, row.SignedInLabel, row.LastUsedLabel, row.Current, sources, recordings);
}
