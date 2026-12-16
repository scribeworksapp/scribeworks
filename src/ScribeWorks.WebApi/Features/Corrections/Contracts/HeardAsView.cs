namespace ScribeWorks.WebApi.Features.Corrections.Contracts;

/// <summary>One way a word was misheard, and how often.</summary>
public record HeardAsView(string Text, int Times);
