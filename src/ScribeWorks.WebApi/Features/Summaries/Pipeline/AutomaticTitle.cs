using System.Text.RegularExpressions;

namespace ScribeWorks.WebApi.Features.Summaries.Pipeline;

// The name the phone gives a recording nobody named: "<Source> · <d MMM HH:mm>", such as "Phone mic · 18 Dec 11:32". Keep it
// the same as the phone's defaultTitle.ts and the web's isDefaultTitle.ts.
public static partial class AutomaticTitle
{
    public static bool Is(string title) => Pattern().IsMatch(title.Trim());

    [GeneratedRegex(@"^[^·]+ · [0-9]{1,2} [A-Z][a-z]{2} [0-9]{2}:[0-9]{2}$")]
    private static partial Regex Pattern();
}
