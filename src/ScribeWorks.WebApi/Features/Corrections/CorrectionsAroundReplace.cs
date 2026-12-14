using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Corrections;

[RegisterPerRequest(For = typeof(ICorrectionsAroundReplace))]
public sealed class CorrectionsAroundReplace : ICorrectionsAroundReplace
{
    public Task BeforeAsync(Guid recordingId)
    {
#pragma warning disable S1135
        // TODO: write LineSnapshot on the corrected lines.
#pragma warning restore S1135
        return Task.CompletedTask;
    }

    public Task AfterAsync(Guid recordingId, Guid runId)
    {
#pragma warning disable S1135
        // TODO: restore the corrections that still fit, and detach the rest.
#pragma warning restore S1135
        return Task.CompletedTask;
    }
}
