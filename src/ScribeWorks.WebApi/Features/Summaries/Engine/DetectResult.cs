namespace ScribeWorks.WebApi.Features.Summaries.Engine;

// The choice with how sure the model was (0 to 100, scores normalised to sum 100), the runner-up if there is one, and the
// part of the transcript it read. Below SURE_AT the caller uses General and marks the summary "Not sure" (D16).
public sealed record DetectResult(
    Guid TemplateId,
    int Confidence,
    Guid? RunnerUpTemplateId,
    int? RunnerUpConfidence,
    long SampleFromMs,
    long SampleToMs)
{
    public const int SURE_AT = 60;

    public bool NotSure => Confidence < SURE_AT;
}
