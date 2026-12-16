namespace ScribeWorks.AppCompat.Api;

// The builds a break affects, in words: "app 0.0.52 to 0.0.58".
public static class Builds
{
    public static string Describe(IEnumerable<string> names)
    {
        var all = names.Distinct().ToList();
        var versions = all.Where(n => Version.TryParse(n, out _)).OrderBy(Version.Parse).ToList();
        var others = all.Except(versions).ToList();
        var parts = new List<string>();
        if (versions.Count > 0)
        {
            parts.Add("app " + versions.Count switch
            {
                1 => versions[0],
                2 => $"{versions[0]} and {versions[1]}",
                _ => $"{versions[0]} to {versions[^1]}",
            });
        }

        parts.AddRange(others);
        return string.Join(" and ", parts);
    }
}
