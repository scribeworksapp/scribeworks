namespace ScribeWorks.WebApi.Features.Recordings.Contracts;

/// <summary>
/// The languages of a recording (K6, D5, D6): null on the page for a recording without spans. Label lists every language that was
/// on, Mixed is true when there was more than one, MainLabel is the language with the most words (the recording's Language), and
/// HeardLabel says how the words were shared (null when the recording is not mixed).
/// </summary>
public record RecordingLanguagesView(string Label, bool Mixed, string? HeardLabel, string MainLabel, IReadOnlyList<LanguageSpanView> Spans);
