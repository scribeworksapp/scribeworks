using ScribeWorks.WebApi.Features.Ai.Routing;

namespace ScribeWorks.WebApi.Features.Ai.Settings;

// The sentences on Settings > AI, made on the server.
public static class AiSettingsText
{
    public const string NOT_SET_UP_NOTE = "Add a provider in Settings › AI to turn on summaries and clean-up.";

    public const string DENY_NOTE = "Sends provider.data_collection = deny on every OpenRouter call. Some cheap and free models disappear from the picker.";

    public const string TRANSCRIPTION_NOTE = "Pick a speech model so phones can transcribe on this server.";

    private const string AUDIO = "Audio never goes to an LLM.";

    private const string OPEN_ROUTER_HOSTS = "OpenRouter and the model's host";

    public static string TaskLabel(LlmTask task) => task switch
    {
        LlmTask.Default => "Default",
        LlmTask.Summary => "Summary",
        LlmTask.Transcription => "Transcription",
        _ => "Clean-up",
    };

    public static string TaskKey(LlmTask task) => task.ToString().ToLowerInvariant();

    // Counts the tasks whose primary or fallback runs in the cloud, and says where the text goes.
    public static string Privacy(IReadOnlyList<TaskRoute?> routes, bool denyDataCollection, TaskRoute? transcription = null)
    {
        var audio = Audio(transcription, denyDataCollection);
        if (routes.All(r => r == null))
        {
            return "No task has a model yet, so no transcript text is sent anywhere. " + audio;
        }

        var leaving = routes.Where(r => r != null && Models(r).Any(m => m.Where == ModelWhere.Cloud)).ToList();
        if (leaving.Count == 0)
        {
            return "No transcript text leaves your network. " + audio;
        }

        var cloud = leaving.SelectMany(r => Models(r!)).Where(m => m.Where == ModelWhere.Cloud).ToList();
        var usesOpenRouter = cloud.Any(m => m.Kind == ProviderKind.OpenRouter);
        var places = cloud.Where(m => m.Kind != ProviderKind.OpenRouter).Select(m => m.ProviderName).Distinct().ToList();
        if (usesOpenRouter)
        {
            places.Insert(0, OPEN_ROUTER_HOSTS);
        }

        var text = $"Transcript text for {leaving.Count} of {routes.Count} tasks leaves your network, to {Join(places)}. ";
        if (usesOpenRouter)
        {
            text += denyDataCollection
                ? "OpenRouter is set to use only hosts that don't keep the text. "
                : "OpenRouter may use hosts that keep the text. ";
        }

        return text + audio;
    }

    // Audio only reaches a model when an admin set one for Transcription, and then only from phones that choose it.
    private static string Audio(TaskRoute? transcription, bool denyDataCollection)
    {
        if (transcription == null)
        {
            return AUDIO;
        }

        var models = Models(transcription).ToList();
        var places = models.Select(m => m.Kind == ProviderKind.OpenRouter && m.Where == ModelWhere.Cloud ? OPEN_ROUTER_HOSTS : m.ProviderName).Distinct().ToList();
        var text = $"Audio from phones that transcribe on this server goes to {Join(places)}";
        if (models.All(m => m.Where == ModelWhere.Local))
        {
            return text + ", which runs on your network.";
        }

        if (!models.Any(m => m.Kind == ProviderKind.OpenRouter))
        {
            return text + ".";
        }

        return text + (denyDataCollection ? ", using only hosts that don't keep the audio." : ", which may use hosts that keep the audio.");
    }

    private static IEnumerable<RoutedModel> Models(TaskRoute route) => route.Fallback == null ? [route.Primary] : [route.Primary, route.Fallback];

    private static string Join(List<string> places) =>
        places.Count == 1 ? places[0] : string.Join(", ", places.Take(places.Count - 1)) + " and " + places[^1];
}
