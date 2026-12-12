using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.Recordings.Contracts;

/// <summary>
/// One span of the languages that were on while recording (K6). From FromMs on, Codes were on, in the person's order; an empty list
/// means any language. LanguagesRules answers 400 with field "languages" for a bad list.
/// </summary>
public record LanguageSpanInput([property: JsonRequired] long FromMs, [property: JsonRequired] IReadOnlyList<string> Codes);
