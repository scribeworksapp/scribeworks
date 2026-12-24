using System.Text.Json;
using ScribeWorks.WebApi.Features.Cleanup.Engine;

namespace Scr1759.Runner;

// Today's server check, called as it is.
public sealed class AppGuard : IGuard
{
    public string Name => "app";

    public (bool Keep, string Reason) Judge(string raw, string clean, CleanupMode mode, JsonElement options)
        => MeaningGuard.Keep(raw, clean, mode) ? (true, "kept") : (false, "rejected");
}
