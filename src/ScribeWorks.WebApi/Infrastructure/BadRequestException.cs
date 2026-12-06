namespace ScribeWorks.WebApi.Infrastructure;

// Thrown by services when a request payload references data that does not
// exist or violates a domain rule; mapped to 400 by ApiExceptionFilterAttribute.
// Field, when given, names the request field the message is about (camelCase, as in the JSON).
public sealed class BadRequestException(string message, string? field = null) : Exception(message)
{
    public string? Field { get; } = field;
}
