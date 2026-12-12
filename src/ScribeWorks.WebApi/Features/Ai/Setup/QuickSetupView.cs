namespace ScribeWorks.WebApi.Features.Ai.Setup;

// What quick setup added and the models it picked for Clean-up and Summary (ai/quick-setup.json).
public sealed record QuickSetupView(QuickSetupProviderView Provider, QuickSetupPickView Cleanup, QuickSetupPickView Summary);
