using System.Text.Json;
using ScribeWorks.WebApi.Features.Cleanup.Engine;

namespace Scr1759.Runner;

// A clean-up check under test. One class per file; the runner finds it by Name, so a new one needs no other edit.
// Reason is a short fixed code (never text from the line).
public interface IGuard
{
    string Name { get; }

    (bool Keep, string Reason) Judge(string raw, string clean, CleanupMode mode, JsonElement options);
}
