namespace ScribeWorks.WebApi.Infrastructure;

// Thrown by services when a request is valid in shape but conflicts with the
// current state of the resource; mapped to 409 by ApiExceptionFilterAttribute. Body, when given, is the 409 reply's body instead of
// the usual { error } (line_changed also says what the line reads now).
public sealed class ConflictException(string message, object? body = null) : Exception(message)
{
    public object? Body { get; } = body;
}
