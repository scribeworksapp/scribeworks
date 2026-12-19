using ScribeWorks.WebApi.Features.Ai.Routing;

namespace ScribeWorks.WebApi.Features.Ai.Settings;

// The sentences on Settings > AI, made on the server.
public static class AiSettingsText
{
    public const string NOT_SET_UP_NOTE = "Add a provider in Settings › AI to turn on summaries and clean-up.";

    public const string DENY_NOTE = "Sends provider.data_collection = deny on every OpenRouter call. Some cheap and free models disappear from the picker.";

    private const string AUDIO = "Audio never goes to an LLM.";

    private const string CLOUD_AUDIO = "Meeting audio goes to a cloud speech model only for people who agreed to it.";

    private const string OPEN_ROUTER_HOSTS = "OpenRouter and the model's host";

    public static string TaskLabel(LlmTask task) => task switch
    {
        LlmTask.Default => "Default",
        LlmTask.Summary => "Summary",
        _ => "Clean-up",
    };

    public static string TaskKey(LlmTask task) => task.ToString().ToLowerInvariant();

    // Counts the tasks whose primary or fallback runs in the cloud, and says where the text goes. cloudSpeech: people can pick a cloud model to
    // transcribe with, so the note can't promise that no audio leaves.
    public static string Privacy(IReadOnlyList<TaskRoute?> routes, bool denyDataCollection, bool cloudSpeech)
    {
        var audio = cloudSpeech ? CLOUD_AUDIO : AUDIO;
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

    private static IEnumerable<RoutedModel> Models(TaskRoute route) => route.Fallback == null ? [route.Primary] : [route.Primary, route.Fallback];

    private static string Join(List<string> places) =>
        places.Count == 1 ? places[0] : string.Join(", ", places.Take(places.Count - 1)) + " and " + places[^1];
}
