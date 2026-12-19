namespace ScribeWorks.WebApi.Features.VoiceProfiles.Shared;

// The places whose residents can't sign for shared matching: the admin's list, or the default one.
public static class SharedPlaces
{
    public static readonly IReadOnlyList<string> Defaults = ["EU and EEA", "United Kingdom", "Switzerland", "Illinois", "Texas", "Washington", "Colorado"];

    private static readonly Dictionary<string, string> Spoken = new(StringComparer.OrdinalIgnoreCase)
    {
        ["EU and EEA"] = "the EU or EEA",
        ["United Kingdom"] = "the UK",
    };

    // Null (never saved) is the default list.
    public static IReadOnlyList<string> Parse(string? stored)
        => stored is null
            ? Defaults
            : stored.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

    public static string Join(IReadOnlyList<string> places) => string.Join('\n', places);

    // "the EU or EEA, the UK, Switzerland, Illinois, Texas, Washington or Colorado".
    public static string Phrase(IReadOnlyList<string> places)
    {
        var spoken = places.Select(p => Spoken.GetValueOrDefault(p, p)).ToList();
        return spoken.Count switch
        {
            0 => string.Empty,
            1 => spoken[0],
            _ => $"{string.Join(", ", spoken.Take(spoken.Count - 1))} or {spoken[^1]}",
        };
    }
}
