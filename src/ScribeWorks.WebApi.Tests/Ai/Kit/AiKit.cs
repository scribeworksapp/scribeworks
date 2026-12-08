using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Tests.Ai.Kit;

// Writes and reads the AI rows (providers, models, task settings, calls) that only an admin's setup or a job produces, through
// AppDbContext. One of the allowed database exceptions (see ApiTestFixture). Keys are sealed the way the server seals them.
public sealed class AiKit(IServiceProvider services, TimeProvider clock)
{
    public const string DEFAULT_MODEL_ID = "llama3.1:8b";

    // One provider. A key is sealed and its last four kept. Replaces nothing: each call adds a provider with a new id.
    public async Task<LlmProvider> ProviderAsync(Action<LlmProvider>? change = null, string? apiKey = null)
    {
        var now = clock.GetUtcNow();
        var provider = new LlmProvider
        {
            Id = Guid.NewGuid(),
            Name = "Test provider",
            Kind = ProviderKind.Local,
            Where = ModelWhere.Local,
            BaseUrl = "http://localhost:11434/v1",
            Status = ProviderStatus.Working,
            StatusSince = now,
        };
        change?.Invoke(provider);
        if (apiKey != null)
        {
            provider.ProtectedApiKey = services.GetRequiredService<IDataProtectionProvider>().CreateProtector(LlmSettings.KEY_PURPOSE).Protect(apiKey);
            provider.KeyLast4 = apiKey.Length >= 4 ? apiKey[^4..] : apiKey;
        }
        await InScopeAsync(async db =>
        {
            db.LlmProviders.Add(provider);
            await db.SaveChangesAsync();
        });
        return provider;
    }

    public async Task<LlmModel> ModelAsync(Guid providerId, string modelId = DEFAULT_MODEL_ID, Action<LlmModel>? change = null)
    {
        var model = new LlmModel
        {
            ProviderId = providerId,
            ModelId = modelId,
            Label = modelId,
            ContextTokens = 8192,
            LastSeenAt = clock.GetUtcNow(),
        };
        change?.Invoke(model);
        await InScopeAsync(async db =>
        {
            db.LlmModels.Add(model);
            await db.SaveChangesAsync();
        });
        return model;
    }

    // Sets a task's model and fallback, replacing the task's row.
    public async Task<LlmTaskSetting> TaskAsync(LlmTask task, ModelRef? model, ModelRef? fallback = null)
    {
        var setting = new LlmTaskSetting
        {
            Task = task,
            ProviderId = model?.ProviderId,
            ModelId = model?.ModelId,
            FallbackProviderId = fallback?.ProviderId,
            FallbackModelId = fallback?.ModelId,
        };
        await InScopeAsync(async db =>
        {
            await db.LlmTaskSettings.Where(s => s.Task == task).ExecuteDeleteAsync();
            db.LlmTaskSettings.Add(setting);
            await db.SaveChangesAsync();
        });
        return setting;
    }

    public async Task<LlmCall> CallAsync(Guid providerId, Action<LlmCall>? change = null)
    {
        var call = new LlmCall
        {
            Id = Guid.NewGuid(),
            RunId = Guid.NewGuid(),
            Task = LlmTask.Summary,
            Kind = LlmCallKind.Run,
            ProviderId = providerId,
            ModelId = DEFAULT_MODEL_ID,
            ProviderName = "Test provider",
            ModelLabel = DEFAULT_MODEL_ID,
            Where = ModelWhere.Local,
            InputTokens = 1000,
            OutputTokens = 200,
            CostSource = CostSource.Free,
            At = clock.GetUtcNow(),
        };
        change?.Invoke(call);
        await InScopeAsync(async db =>
        {
            db.LlmCalls.Add(call);
            await db.SaveChangesAsync();
        });
        return call;
    }

    public Task<LlmProvider?> ReadProviderAsync(Guid id) => InScopeAsync(db => db.LlmProviders.AsNoTracking().SingleOrDefaultAsync(p => p.Id == id));

    public Task<LlmModel?> ReadModelAsync(Guid providerId, string modelId)
        => InScopeAsync(db => db.LlmModels.AsNoTracking().SingleOrDefaultAsync(m => m.ProviderId == providerId && m.ModelId == modelId));

    public Task<LlmTaskSetting?> ReadTaskAsync(LlmTask task) => InScopeAsync(db => db.LlmTaskSettings.AsNoTracking().SingleOrDefaultAsync(s => s.Task == task));

    public Task<LlmCall?> ReadCallAsync(Guid id) => InScopeAsync(db => db.LlmCalls.AsNoTracking().SingleOrDefaultAsync(c => c.Id == id));

    private async Task<T> InScopeAsync<T>(Func<AppDbContext, Task<T>> action)
    {
        using var scope = services.CreateScope();
        return await action(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    private Task InScopeAsync(Func<AppDbContext, Task> action) => InScopeAsync(async db =>
    {
        await action(db);
        return 0;
    });
}
