namespace ScribeWorks.WebApi.Infrastructure;

// Thrown by services when a caller is over a rate limit; mapped to 429 by ApiExceptionFilterAttribute.
public sealed class TooManyRequestsException(string message) : Exception(message)
{
}
