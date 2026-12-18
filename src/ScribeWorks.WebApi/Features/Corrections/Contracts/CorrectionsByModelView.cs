namespace ScribeWorks.WebApi.Features.Corrections.Contracts;

/// <summary>Corrections per speech model; Per1000 is per 1,000 transcribed words.</summary>
public record CorrectionsByModelView(string Model, int Corrections, int Words, double Per1000);
