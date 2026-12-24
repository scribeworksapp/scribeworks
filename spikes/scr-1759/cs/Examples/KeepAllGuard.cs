using System.Text.Json;
using ScribeWorks.WebApi.Features.Cleanup.Engine;

namespace Scr1759.Runner.Examples;

// The smallest possible guard: a new file with an IGuard, nothing else edited. It keeps every line.
public sealed class KeepAllGuard : IGuard
{
    public string Name => "example-keep-all";

    public (bool Keep, string Reason) Judge(string raw, string clean, CleanupMode mode, JsonElement options) => (true, "kept");
}
