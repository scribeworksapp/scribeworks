using System.Globalization;
using ScribeWorks.WebApi.Features.Ai.Providers;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Transcription.Models;

namespace ScribeWorks.WebApi.Features.Transcription.Admin.Cloud;

// The words and links for a hosted speech model. A provider doesn't say which languages a model knows, so the languages come from
// the model's name: a Whisper model knows what Whisper knows, and any other is "Many languages" with no list, which the phone
// never greys out.
public static class CloudSpeechLabels
{
    public const string HOUR_SUFFIX = " / hour";

    private const string MANY_LANGUAGES = "Many languages";
    private const string OPENROUTER_POLICY = "https://openrouter.ai/privacy";
    private const string OPENAI_POLICY = "https://openai.com/policies/privacy-policy";
    private const string OPENAI_HOST = "openai.com";
    private const decimal SECONDS_PER_HOUR = 3600m;

    public static string LanguagesLabel(string modelId) => Known(modelId)?.LanguagesLabel ?? MANY_LANGUAGES;

    public static IReadOnlyList<string> Languages(string modelId) => Known(modelId)?.Languages ?? [];

    // "$0.11 / hour" from a price per second. Under a cent says so rather than rounding to nothing.
    public static string PerHour(decimal perSecond)
    {
        var hour = perSecond * SECONDS_PER_HOUR;
        if (hour == 0)
        {
            return "Free";
        }

        return hour < 0.01m ? "<$0.01" + HOUR_SUFFIX : "$" + hour.ToString("0.00", CultureInfo.InvariantCulture) + HOUR_SUFFIX;
    }

    // The phone's wording of that price: "About $0.11 an hour".
    public static string PhonePrice(string priceLabel)
        => priceLabel.EndsWith(HOUR_SUFFIX, StringComparison.Ordinal) ? $"About {priceLabel[..^HOUR_SUFFIX.Length]} an hour" : priceLabel;

    public static string KindLabel(ProviderRecord provider) => provider.Kind == ProviderKind.OpenRouter ? "OpenRouter" : "Custom endpoint";

    public static string Host(ProviderRecord provider)
        => Uri.TryCreate(provider.BaseUrl, UriKind.Absolute, out var uri) && uri.Host.Length > 0 ? uri.Host : provider.BaseUrl;

    // The provider's own data-policy page, when we know it. A custom endpoint has none we can name.
    public static string? PolicyUrl(ProviderRecord provider)
    {
        if (provider.Kind == ProviderKind.OpenRouter)
        {
            return OPENROUTER_POLICY;
        }

        var host = Host(provider);
        return host.Equals(OPENAI_HOST, StringComparison.OrdinalIgnoreCase) || host.EndsWith("." + OPENAI_HOST, StringComparison.OrdinalIgnoreCase) ? OPENAI_POLICY : null;
    }

    // OpenRouter runs no model itself: it sends each request on to a company that does.
    public static bool PassesOn(ProviderRecord provider) => provider.Kind == ProviderKind.OpenRouter;

    // A provider that runs on a server of its own (Ollama) has no speech endpoint; every other kind may.
    public static bool CanTranscribe(ProviderRecord provider) => provider.Kind != ProviderKind.Local;

    private static LocalSpeechModel? Known(string modelId)
        => modelId.Contains("whisper", StringComparison.OrdinalIgnoreCase) ? SpeechModelCatalog.All.FirstOrDefault(m => m.Engine == SpeechEngineKind.Whisper) : null;
}
