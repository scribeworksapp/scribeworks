using System.Net.Http.Json;

namespace ScribeWorks.WebApi.Tests.Speakers;

// One K3 route for the route tests. Path holds {id}, {speakerId} and {index}; Body is a valid body, InvalidBody one that must
// be a 400. Both are null when the route has none.
public record K3Route(string Name, HttpMethod Method, string Path, object? Body = null, object? InvalidBody = null)
{
    public bool IsRecordingRoute => Path.Contains("{id}");

    public HttpRequestMessage Request(Guid recordingId, Guid speakerId, object? body)
    {
        var path = Path.Replace("{id}", recordingId.ToString()).Replace("{speakerId}", speakerId.ToString()).Replace("{index}", "0");
        var request = new HttpRequestMessage(Method, path);
        if (body != null)
        {
            request.Content = JsonContent.Create(body);
        }

        return request;
    }

    public override string ToString() => Name;
}
