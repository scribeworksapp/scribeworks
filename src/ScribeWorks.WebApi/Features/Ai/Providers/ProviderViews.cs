using System.Globalization;
using ScribeWorks.WebApi.Features.Ai.Contracts;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Labels;
using ScribeWorks.WebApi.Features.Ai.Routing;

namespace ScribeWorks.WebApi.Features.Ai.Providers;

// A provider row as the browser sees it (L3). The key is never here, only its last four characters. Every label is made here.
public static class ProviderViews
{
    // A model whose window is under this is split into parts for a long recording (W7).
    public const int SMALL_CONTEXT_TOKENS = 16_384;

    public static ProviderView From(ProviderRecord provider, IReadOnlyList<LlmModel> models, int speechModels)
    {
        var live = models.Where(m => m.GoneAt == null).OrderBy(m => m.ModelId, StringComparer.Ordinal).ToList();
        var (status, statusLabel) = Status(provider.Status);
        return new ProviderView(
            provider.Id,
            provider.Name,
            KindText(provider.Kind),
            KindLabel(provider),
            provider.Where == ModelWhere.Local ? "local" : "cloud",
            provider.Kind == ProviderKind.OpenRouter ? new Uri(provider.BaseUrl).Host : provider.BaseUrl,
            live.Count,
            status,
            statusLabel,
            provider.Status == ProviderStatus.NotInUse ? null : "Since " + provider.StatusSince.ToUniversalTime().ToString("d MMM, HH:mm", CultureInfo.InvariantCulture),
            provider.CreditLabel ?? DefaultCredit(provider.Kind),
            provider.LimitLabel,
            provider.ServerLabel,
            provider.KeyLast4,
            provider.LockedByEnvironment,
            [.. live.Select(ModelView)],
            SpeechLabel(speechModels));
    }

    // "2 speech models", "1 speech model" or "None": the cloud speech models of the provider the admin offers.
    public static string SpeechLabel(int offered) => offered switch
    {
        <= 0 => "None",
        1 => "1 speech model",
        _ => offered.ToString(CultureInfo.InvariantCulture) + " speech models",
    };

    public static string KindText(ProviderKind kind) => kind switch
    {
        ProviderKind.OpenRouter => "openrouter",
        ProviderKind.Local => "local",
        _ => "custom",
    };

    private static ProviderModelView ModelView(LlmModel model) => new(
        model.ModelId,
        model.Label,
        model.ContextTokens > 0 ? model.ContextTokens : null,
        model.ContextTokens > 0 ? TokenLabels.Context(model.ContextTokens) : "Unknown",
        model.Enabled,
        model.ContextTokens is > 0 and < SMALL_CONTEXT_TOKENS);

    private static string DefaultCredit(ProviderKind kind) => kind == ProviderKind.Local ? "Free" : "Not reported";

    // "Local server · Ollama" from the server label "Ollama 0.9": the words before the version.
    private static string KindLabel(ProviderRecord provider)
    {
        switch (provider.Kind)
        {
            case ProviderKind.OpenRouter:
                return "OpenRouter";
            case ProviderKind.Custom:
                return "Custom endpoint";
        }
        var server = string.Join(' ', (provider.ServerLabel ?? "").Split(' ', StringSplitOptions.RemoveEmptyEntries).TakeWhile(word => !char.IsDigit(word[0])));
        return server.Length == 0 ? "Local server" : "Local server · " + server;
    }

    private static (string Status, string Label) Status(ProviderStatus status) => status switch
    {
        ProviderStatus.Working => ("working", "Working"),
        ProviderStatus.Unreachable => ("unreachable", "Unreachable"),
        ProviderStatus.KeyRefused => ("key_refused", "Key refused"),
        ProviderStatus.NoCredit => ("no_credit", "No credit"),
        _ => ("not_in_use", "Not in use"),
    };
}
