namespace ScribeWorks.WebApi.Features.Findings;

// The switch's place in the configuration. Added last, so it is read before the environment; see FindingsSwitchProvider.
public static class FindingsSetup
{
    public static void AddScribeWorksFindings(this WebApplicationBuilder builder)
    {
        var provider = new FindingsSwitchProvider();
        ((IConfigurationBuilder)builder.Configuration).Add(provider);
        builder.Services.AddSingleton(provider);
    }
}
