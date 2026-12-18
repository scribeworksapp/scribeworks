using System.Diagnostics.CodeAnalysis;

namespace ScribeWorks.WebApi.Features.Transcription.Models;

// Names a speech model in every API and row (K2): `local/<modelId>` or `cloud/<providerId as N format>/<modelId>`. A cloud model
// id is everything after the second slash, so `openai/whisper-1` and ids with a colon survive the round trip.
public sealed record SpeechModelRef
{
    private const string LOCAL = "local";
    private const string CLOUD = "cloud";

    private SpeechModelRef(string modelId, Guid? providerId)
    {
        ModelId = modelId;
        ProviderId = providerId;
    }

    public string ModelId { get; }

    public Guid? ProviderId { get; }

    public bool IsCloud => ProviderId != null;

    public static SpeechModelRef Local(string modelId) => new(modelId, null);

    public static SpeechModelRef Cloud(Guid providerId, string modelId) => new(modelId, providerId);

    public static bool TryParse(string? value, [NotNullWhen(true)] out SpeechModelRef? model)
    {
        model = null;
        if (value is null)
        {
            return false;
        }

        var parts = value.Split('/', 3);
        if (parts is [LOCAL, { Length: > 0 } localId] && !localId.Contains('/'))
        {
            model = Local(localId);
            return true;
        }

        if (parts is [CLOUD, { Length: 32 } provider, { Length: > 0 } cloudId] && Guid.TryParseExact(provider, "N", out var providerId))
        {
            model = Cloud(providerId, cloudId);
            return true;
        }

        return false;
    }

    public override string ToString() => ProviderId is { } provider ? $"{CLOUD}/{provider:N}/{ModelId}" : $"{LOCAL}/{ModelId}";
}
