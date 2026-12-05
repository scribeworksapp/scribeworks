namespace ScribeWorks.WebApi.Features.Webhooks;

// The caller is signed in but may not do this (a person who isn't an admin making a server webhook). Meant to answer 403.
public sealed class ForbiddenException(string message) : Exception(message)
{
}
