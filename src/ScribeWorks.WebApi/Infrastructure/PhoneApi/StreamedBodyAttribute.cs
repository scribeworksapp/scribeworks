namespace ScribeWorks.WebApi.Infrastructure;

// A body the action reads from Request.Body, so the model binder never sees it. Lists the media types the server accepts.
// Not [Consumes]: that would make the server refuse other types with a different reply.
[AttributeUsage(AttributeTargets.Method)]
public sealed class StreamedBodyAttribute(params string[] mediaTypes) : Attribute
{
    public IReadOnlyList<string> MediaTypes { get; } = mediaTypes;
}
