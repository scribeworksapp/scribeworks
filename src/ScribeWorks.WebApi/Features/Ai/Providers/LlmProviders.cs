namespace ScribeWorks.WebApi.Features.Ai.Providers;

// The two providers with fixed ids. "From setup" is made by the upgrade from SCR-3's one endpoint (D15). "From environment" is
// never stored: it stands for the SCRIBEWORKS_LLM_* variables while they are set (D14).
public static class LlmProviders
{
    public static readonly Guid FROM_SETUP_ID = new("5c6a0001-6c1b-4f0e-9a3d-0a1b2c3d4e01");

    public static readonly Guid ENVIRONMENT_ID = new("5c6a0002-6c1b-4f0e-9a3d-0a1b2c3d4e02");

    public const string FROM_SETUP_NAME = "From setup";

    public const string ENVIRONMENT_NAME = "From environment";
}
