namespace ScribeWorks.WebApi.Features.Ai.Routing;

// The jobs that send text to a model. Default is the model a task falls back on when it has none of its own (D4, D12).
public enum LlmTask
{
    Default,
    Summary,
    Cleanup,
    Transcription,
}
