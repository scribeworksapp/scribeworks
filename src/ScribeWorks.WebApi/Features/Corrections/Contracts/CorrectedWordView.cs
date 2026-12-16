namespace ScribeWorks.WebApi.Features.Corrections.Contracts;

/// <summary>A word people correct to, with every way it was misheard on one row (W13).</summary>
public record CorrectedWordView(string WriteAs, IReadOnlyList<HeardAsView> HeardAs, int Times, int Recordings, bool InServerVocabulary);
