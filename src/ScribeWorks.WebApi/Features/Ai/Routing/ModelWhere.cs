namespace ScribeWorks.WebApi.Features.Ai.Routing;

// Where a model runs. Set by the admin on the provider, never guessed from a URL. A Local task never falls back to Cloud (D6).
public enum ModelWhere
{
    Local,
    Cloud,
}
