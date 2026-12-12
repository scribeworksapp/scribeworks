namespace ScribeWorks.WebApi.Features.Recordings.Contracts;

/// <summary>One span on the page (K6): when it starts as a clock label, the languages that were on, and their two-letter tags.</summary>
public record LanguageSpanView(long FromMs, string TimeLabel, string Label, string ShortLabel);
