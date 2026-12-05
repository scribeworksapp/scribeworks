using System.Text.Json;

namespace ScribeWorks.WebApi.Features.Events;

// How an event is written to the queue and read back: camelCase, the same on every instance.
public static class EventJson
{
    public static readonly JsonSerializerOptions Options = JsonSerializerOptions.Web;
}
