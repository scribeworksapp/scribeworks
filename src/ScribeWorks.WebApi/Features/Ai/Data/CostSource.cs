namespace ScribeWorks.WebApi.Features.Ai.Data;

// Where a call's cost came from: the provider's own figure, our price table times the tokens, free (a local model), or not known.
public enum CostSource
{
    Reported,
    Priced,
    Free,
    Unknown,
}
