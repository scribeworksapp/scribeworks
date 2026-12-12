namespace ScribeWorks.WebApi.Features.Setup;

// GET /api/admin/setup (K6, setup/admin-setup.json): which of the phone's two server steps an admin is offered, and why one is left out.
public sealed record AdminSetupView(AiProviderStepView AiProvider, WhoCanJoinStepView WhoCanJoin);
