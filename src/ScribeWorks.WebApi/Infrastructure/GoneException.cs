namespace ScribeWorks.WebApi.Infrastructure;

// Thrown by services when a resource existed and can no longer be used (an invite already used or expired); mapped to 410 by
// ApiExceptionFilterAttribute.
public sealed class GoneException(string message) : Exception(message)
{
}
