namespace ScribeWorks.WebApi.Infrastructure;

// Thrown by services when a caller's credentials don't prove who they are; mapped to 401 by ApiExceptionFilterAttribute.
public sealed class UnauthorizedException(string message) : Exception(message)
{
}
