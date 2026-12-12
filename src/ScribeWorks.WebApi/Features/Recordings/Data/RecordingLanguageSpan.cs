namespace ScribeWorks.WebApi.Features.Recordings.Data;

// From FromMs on, these language codes (lower case, in the person's order) were on. An empty list means any language, detected per phrase.
public record RecordingLanguageSpan(long FromMs, IReadOnlyList<string> Codes);
