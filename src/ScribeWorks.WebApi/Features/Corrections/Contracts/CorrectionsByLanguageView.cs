namespace ScribeWorks.WebApi.Features.Corrections.Contracts;

/// <summary>Corrections per language; Per1000 is per 1,000 transcribed words.</summary>
public record CorrectionsByLanguageView(string Language, int Corrections, int Words, double Per1000);
