namespace ScribeWorks.WebApi.Features.Recordings.Contracts;

/// <summary>
/// The languages of a recording (K6, D5, D6): null on the page for a recording without spans. Label lists the languages heard, most
/// words first; Mixed is true when two or more were heard; HeardLabel says how the words were shared (null when no line has a
/// language); MainLabel is the language with the most words (the recording's Language); Spans say which languages were on, and when.
/// </summary>
public record RecordingLanguagesView(string Label, bool Mixed, string? HeardLabel, string MainLabel, IReadOnlyList<LanguageSpanView> Spans);
