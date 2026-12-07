using ScribeWorks.WebApi.Features.Ai.Routing;

namespace ScribeWorks.WebApi.Tests.Ai.Kit;

// The two states most fixtures need: the server has a Default model (summaries and clean-up are set up), or no task has a model.
public static class AiKitDefaults
{
    // A local provider with one model, set as the Default task. Calling it again replaces the Default with a new provider.
    public static async Task<ModelRef> SetUpDefaultAsync(this AiKit ai, string modelId = "test-model", string providerName = "Test provider", string baseUrl = "http://localhost:11434/v1")
    {
        var provider = await ai.ProviderAsync(p =>
        {
            p.Name = providerName;
            p.BaseUrl = baseUrl;
        });
        await ai.ModelAsync(provider.Id, modelId);
        var model = new ModelRef(provider.Id, modelId);
        await ai.TaskAsync(LlmTask.Default, model);
        return model;
    }

    // No task has a model.
    public static async Task ClearTasksAsync(this AiKit ai)
    {
        foreach (var task in Enum.GetValues<LlmTask>())
        {
            await ai.TaskAsync(task, null);
        }
    }
}
