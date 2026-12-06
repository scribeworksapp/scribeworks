namespace ScribeWorks.WebApi.Features.Summaries.Llm;

// One chat message. Content is transcript or summary text, so it is never logged.
public sealed record LlmMessage(LlmRole Role, string Content);
