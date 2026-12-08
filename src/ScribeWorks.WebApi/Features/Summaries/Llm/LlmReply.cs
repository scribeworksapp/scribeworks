namespace ScribeWorks.WebApi.Features.Summaries.Llm;

// The first choice's text and the usage the call reported (zero tokens and a null cost when the reply had none).
public sealed record LlmReply(string Text, LlmUsage Usage);
