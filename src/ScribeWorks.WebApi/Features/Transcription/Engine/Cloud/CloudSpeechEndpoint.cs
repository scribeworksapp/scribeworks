using System.Text;

namespace ScribeWorks.WebApi.Features.Transcription.Engine.Cloud;

// Where one cloud speech model is reached. ToString names the host and model only, so a stray log line can't print the key.
public sealed record CloudSpeechEndpoint(string Url, string Host, string? ApiKey, string ModelId, string ProviderName, bool IsOpenRouter, bool DenyDataCollection)
{
    private bool PrintMembers(StringBuilder builder)
    {
        builder.Append("Host = ").Append(Host).Append(", Model = ").Append(ModelId);
        return true;
    }
}
