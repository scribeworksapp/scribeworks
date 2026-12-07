using System.Globalization;
using ScribeWorks.WebApi.Features.Ai.Contracts;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Labels;
using ScribeWorks.WebApi.Features.Ai.Providers;
using ScribeWorks.WebApi.Features.Ai.Routing;

namespace ScribeWorks.WebApi.Features.Ai.Settings;

// A provider row on Settings > AI. Labels are made here; a key is never read, only its last four.
public static class AiProviderViews
{
    private const string SINCE_FORMAT = "'Since 'd MMM, HH:mm";

    public static ProviderView Of(ProviderRecord provider, IReadOnlyList<LlmModel> models) =>
        Of(provider, models.Select(m => new ProviderModelView(m.ModelId, m.Label, m.ContextTokens, TokenLabels.Context(m.ContextTokens), m.Enabled, Splits(m.ContextTokens))).ToList());

    public static ProviderView Of(ProviderRecord provider, IReadOnlyList<ProviderModelView> models)
    {
        var (status, label) = StatusOf(provider.Status);
        return new ProviderView(
            provider.Id,
            provider.Name,
            provider.Kind.ToString().ToLowerInvariant(),
            KindLabel(provider),
            provider.Where.ToString().ToLowerInvariant(),
            provider.Kind == ProviderKind.OpenRouter ? new Uri(provider.BaseUrl).Host : provider.BaseUrl,
            models.Count,
            status,
            label,
            provider.Status == ProviderStatus.NotInUse ? null : provider.StatusSince.UtcDateTime.ToString(SINCE_FORMAT, CultureInfo.InvariantCulture),
            provider.CreditLabel ?? (provider.Where == ModelWhere.Local ? "Free" : "Not reported"),
            provider.LimitLabel,
            provider.ServerLabel,
            provider.KeyLast4,
            provider.LockedByEnvironment,
            models);
    }

    public static ProviderModelView ModelOf(string modelId, int contextTokens) =>
        new(modelId, modelId, contextTokens, TokenLabels.Context(contextTokens), true, Splits(contextTokens));

    // A recording of an hour is about 12,000 tokens in, so a smaller window splits it into parts.
    private static bool Splits(int contextTokens) => contextTokens < PerHourEstimate.Tokens("summary").Input;

    private static string KindLabel(ProviderRecord provider) => provider.Kind switch
    {
        ProviderKind.OpenRouter => "OpenRouter",
        ProviderKind.Custom => "Custom endpoint",
        _ => provider.ServerLabel is { Length: > 0 } server
            ? "Local server · " + string.Join(' ', server.Split(' ').TakeWhile(word => !char.IsDigit(word[0])))
            : "Local server",
    };

    private static (string Status, string Label) StatusOf(ProviderStatus status) => status switch
    {
        ProviderStatus.Working => ("working", "Working"),
        ProviderStatus.Unreachable => ("unreachable", "Unreachable"),
        ProviderStatus.KeyRefused => ("key_refused", "Key refused"),
        ProviderStatus.NoCredit => ("no_credit", "No credit"),
        _ => ("not_in_use", "Not in use"),
    };
}
