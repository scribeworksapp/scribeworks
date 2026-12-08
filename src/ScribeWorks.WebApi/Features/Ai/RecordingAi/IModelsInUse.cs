namespace ScribeWorks.WebApi.Features.Ai.RecordingAi;

// The models the server already uses: each task's model and fallback that still resolve (D13). A member may regenerate with these
// and nothing else. Local models come first, then the order the settings list them in.
public interface IModelsInUse
{
    Task<IReadOnlyList<ModelInUse>> ListAsync(CancellationToken cancellationToken);
}
