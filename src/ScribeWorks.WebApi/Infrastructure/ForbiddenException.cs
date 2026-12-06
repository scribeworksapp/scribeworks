namespace ScribeWorks.WebApi.Infrastructure;

// Thrown by services when the caller is known and may see the resource but not do this one thing with it (a viewer
// changing a shared recording, a person who isn't an admin making a server webhook); mapped to 403 by
// ApiExceptionFilterAttribute. Not for "no access at all": that is NotFoundException, so a stranger learns nothing.
public sealed class ForbiddenException(string message) : Exception(message)
{
}
