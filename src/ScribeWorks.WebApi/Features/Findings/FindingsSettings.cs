using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Findings;

// The Findings package's own two settings, as the operator set them (Findings__Enabled and Findings__Collector), for the web
// app to follow as well. Read on each use, like the package does.
[RegisterSingleton]
public sealed class FindingsSettings(IConfiguration configuration)
{
    // What ScribeWorks is called in ShipLean, the same in every installation and on both sides.
    public const string APP = "ScribeWorks";

    public const string ENABLED_KEY = "Findings:Enabled";

    public const string COLLECTOR_KEY = "Findings:Collector";

    public const string DEFAULT_COLLECTOR = "https://shiplean.app/v1/findings";

    public string Collector => configuration[COLLECTOR_KEY] is { } value && !string.IsNullOrWhiteSpace(value) ? value : DEFAULT_COLLECTOR;

    // True when the environment turns Findings off, whatever the admin's switch says. Like the package, anything but true is off.
    public bool OffByEnvironment => OperatorValue() is { } value && !(bool.TryParse(value, out var enabled) && enabled);

    // The last provider that has the key wins, as in any configuration; the admin's switch is left out.
    private string? OperatorValue()
    {
        foreach (var provider in ((IConfigurationRoot)configuration).Providers.Reverse())
        {
            if (provider is not FindingsSwitchProvider && provider.TryGet(ENABLED_KEY, out var value))
            {
                return string.IsNullOrWhiteSpace(value) ? null : value;
            }
        }
        return null;
    }
}
