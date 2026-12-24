using System.Text.RegularExpressions;

namespace ScribeWorks.WebApi.Features.Tags;

// What a tag's text is checked as: trimmed, with every run of white space (line breaks too) as one space.
public static partial class TagText
{
    public static string Clean(string? text) => text == null ? "" : WhiteSpace().Replace(text, " ").Trim();

    public static string KeyOf(string cleanName) => cleanName.ToUpperInvariant();

    [GeneratedRegex(@"\s+")]
    private static partial Regex WhiteSpace();

    [GeneratedRegex("^#[0-9a-fA-F]{6}$")]
    public static partial Regex ColourPattern();
}
