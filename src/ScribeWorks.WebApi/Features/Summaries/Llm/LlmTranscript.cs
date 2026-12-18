namespace ScribeWorks.WebApi.Features.Summaries.Llm;

// What a speech model heard in one clip. Language is whatever the provider named it (a code such as "th" or a name such as
// "thai"), or null when it said nothing. Usage carries the cost when the provider reports one; a speech model has no tokens.
public sealed record LlmTranscript(string Text, string? Language, LlmUsage Usage);
