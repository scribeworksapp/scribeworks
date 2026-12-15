namespace ScribeWorks.WebApi.Features.Corrections.Contracts;

/// <summary>The vocabulary rule a correction offers: the words that were heard, and the words to write instead.</summary>
public record WriteAsView(string HeardAs, string WriteAs);
