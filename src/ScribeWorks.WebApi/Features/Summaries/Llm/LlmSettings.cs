using Agoda.IoC.Core;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Summaries.Data;

namespace ScribeWorks.WebApi.Features.Summaries.Llm;

// The endpoint as it is now: each field from its SCRIBEWORKS_LLM_* variable when set, otherwise from the settings row. The key
// is stored sealed with data protection. Nothing is cached, so an admin's change applies to the next job. With no base URL or
// no model the endpoint is null: summaries aren't set up.
[RegisterSingleton(For = typeof(ILlmSettings))]
public sealed class LlmSettings(IServiceScopeFactory scopes, IConfiguration configuration, IDataProtectionProvider protection) : ILlmSettings
{
    public const string KEY_PURPOSE = "ScribeWorks.Summaries.LlmApiKey";

    private readonly IDataProtector _protector = protection.CreateProtector(KEY_PURPOSE);

    public async Task<LlmSetup> GetAsync(CancellationToken cancellationToken)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var row = await db.LlmSettings.AsNoTracking().SingleOrDefaultAsync(r => r.Id == LlmSettingsRow.SINGLE_ID, cancellationToken);

        var baseUrl = LlmEnvironment.Text(configuration, LlmSetup.BASE_URL_KEY) ?? row?.BaseUrl;
        var model = LlmEnvironment.Text(configuration, LlmSetup.MODEL_KEY) ?? row?.Model;
        var contextTokens = LlmEnvironment.ContextTokens(configuration) ?? row?.ContextTokens ?? LlmSetup.DEFAULT_CONTEXT_TOKENS;
        var timeoutSeconds = LlmEnvironment.RequestTimeoutSeconds(configuration) ?? row?.RequestTimeoutSeconds ?? LlmSetup.DEFAULT_REQUEST_TIMEOUT_SECONDS;
        var apiKey = LlmEnvironment.Text(configuration, LlmSetup.API_KEY_KEY) ?? Unprotect(row?.ProtectedApiKey);

        var endpoint = IsHttpUrl(baseUrl) && !string.IsNullOrWhiteSpace(model)
            ? new LlmEndpoint(baseUrl!.Trim().TrimEnd('/'), apiKey, model.Trim(), contextTokens, timeoutSeconds)
            : null;
        return new LlmSetup(
            endpoint,
            row?.AutoSummarise ?? true,
            row?.DefaultMode ?? SummaryMode.Detect,
            row?.DefaultTemplateId);
    }

    public static bool IsHttpUrl(string? value)
        => Uri.TryCreate(value?.Trim(), UriKind.Absolute, out var uri) && uri.Scheme is "http" or "https";

    private string? Unprotect(string? sealedKey) => string.IsNullOrEmpty(sealedKey) ? null : _protector.Unprotect(sealedKey);
}
