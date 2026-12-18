namespace ScribeWorks.WebApi.Infrastructure;

// A service this server called for the request answered badly or not at all. The message is a short code the caller can act on.
public sealed class BadGatewayException(string message) : Exception(message)
{
}
