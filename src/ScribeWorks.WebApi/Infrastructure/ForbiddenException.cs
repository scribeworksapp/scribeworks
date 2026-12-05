namespace ScribeWorks.WebApi.Infrastructure;

// Thrown by services when the caller is signed in but may not do this (a person who isn't an admin making a server
// webhook); mapped to 403 by ApiExceptionFilterAttribute.
public sealed class ForbiddenException(string message) : Exception(message)
{
}
