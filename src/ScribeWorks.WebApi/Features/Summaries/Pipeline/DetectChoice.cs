using ScribeWorks.WebApi.Features.Summaries.Engine;

namespace ScribeWorks.WebApi.Features.Summaries.Pipeline;

// What Detect's scores mean for the job (D16): sure enough (60% or more) uses the template it chose and says "detected";
// otherwise General is used and the summary is marked "Not sure". The top choice and runner-up are kept either way.
public sealed record DetectChoice(TemplateSpec Template, bool Detected, bool NotSure, TemplateSpec Top, TemplateSpec? RunnerUp)
{
    public static DetectChoice Decide(DetectResult result, IReadOnlyList<TemplateSpec> candidates, TemplateSpec general)
    {
        var top = candidates.Single(c => c.Id == result.TemplateId);
        var runnerUp = result.RunnerUpTemplateId == null ? null : candidates.SingleOrDefault(c => c.Id == result.RunnerUpTemplateId);
        return result.NotSure ? new DetectChoice(general, false, true, top, runnerUp) : new DetectChoice(top, true, false, top, runnerUp);
    }
}
