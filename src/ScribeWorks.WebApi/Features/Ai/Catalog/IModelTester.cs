using ScribeWorks.WebApi.Features.Ai.Contracts;

namespace ScribeWorks.WebApi.Features.Ai.Catalog;

// Test a model on one of the admin's recordings (W10).
public interface IModelTester
{
    // Recordings an admin can run Test on.
    Task<IReadOnlyList<SampleRecordingView>> SamplesAsync();

    Task<ModelTestView> TestAsync(ModelTestRequest request);
}
