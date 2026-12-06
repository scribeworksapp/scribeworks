namespace ScribeWorks.WebApi.Features.Agents.Tools;

// The one recording every fake tool result is about, with its links on an example host.
#pragma warning disable S1135, S1075
// TODO: deleted with the fake tool bodies, which the real tools replace
internal static class FakeToolData
{
    public static readonly Guid RecordingId = Guid.Parse("3f2b8c1e-5a47-4d0e-9b36-7c1d2e4f5a60");

    public static readonly DateTimeOffset RecordedAt = new(2026, 12, 5, 13, 30, 0, TimeSpan.FromHours(7));

    public const string TITLE = "Weekly team sync";

    public const string URL = "https://scribe.example.com/recordings/3f2b8c1e-5a47-4d0e-9b36-7c1d2e4f5a60";

    public static string UrlAt(int seconds) => $"{URL}?t={seconds}";
}
#pragma warning restore S1135, S1075
