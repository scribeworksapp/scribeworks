using System.Reflection;
using System.Text.Json;
using ScribeWorks.WebApi.Features.Cleanup.Engine;

namespace Scr1759.Runner;

// Not a check: how many negations the guard under test finds in each text, as "raw/clean". The guard itself says nothing about
// them on a line today's check refuses. It calls the guard's own finder, so the frozen file is not edited.
public sealed class NegationFinder : IGuard
{
    private static readonly MethodInfo Find = typeof(LoopAndNegationGuard).GetMethod("Find", BindingFlags.NonPublic | BindingFlags.Static)
        ?? throw new InvalidOperationException("the guard has no Find");

    public string Name => "negation-finder";

    public (bool Keep, string Reason) Judge(string raw, string clean, CleanupMode mode, JsonElement options)
    {
        var before = ((List<string>)Find.Invoke(null, [raw])!).Count;
        var after = ((List<string>)Find.Invoke(null, [clean])!).Count;
        return (before == after, $"{before}/{after}");
    }
}
