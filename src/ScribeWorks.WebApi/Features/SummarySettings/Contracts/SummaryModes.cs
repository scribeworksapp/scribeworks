namespace ScribeWorks.WebApi.Features.SummarySettings.Contracts;

// The values of a mode in the JSON: a person (or the server default for new people) either detects the type or uses a fixed template.
public static class SummaryModes
{
    public const string DETECT = "detect";
    public const string FIXED = "fixed";
}
