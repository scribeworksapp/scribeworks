namespace ScribeWorks.WebApi.Features.Findings;

// Hands the admin's switch to the Findings package, which reads Findings:Enabled from the configuration before each event and
// empties its queue when a reload turns it off. Off is the value "false". On is no value at all, so an operator's
// Findings__Enabled=false still wins.
public sealed class FindingsSwitchProvider : ConfigurationProvider, IConfigurationSource
{
    public IConfigurationProvider Build(IConfigurationBuilder builder) => this;

    // Reloads only on a change. The dictionary is replaced, never edited: other threads read it without a lock.
    public void Apply(bool on)
    {
        if (on == (Data.Count == 0))
        {
            return;
        }
        Data = on
            ? new Dictionary<string, string?>(StringComparer.OrdinalIgnoreCase)
            : new Dictionary<string, string?>(StringComparer.OrdinalIgnoreCase) { [FindingsSettings.ENABLED_KEY] = "false" };
        OnReload();
    }
}
