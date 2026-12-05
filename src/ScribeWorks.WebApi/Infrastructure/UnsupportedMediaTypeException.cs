namespace ScribeWorks.WebApi.Infrastructure;

// Thrown by services when a body arrives in a content type the endpoint does not take; mapped to 415 by
// ApiExceptionFilterAttribute.
public sealed class UnsupportedMediaTypeException(string message) : Exception(message)
{
}
