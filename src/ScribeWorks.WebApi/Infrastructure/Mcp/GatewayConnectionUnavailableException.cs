namespace ScribeWorks.WebApi.Infrastructure.Mcp;

// Thrown when GetOrCreateGatewayAsync exhausts its retry budget without a live connection. The bearer handler maps this to 503.
public sealed class GatewayConnectionUnavailableException : Exception
{
    public const string Error = "gateway_connection_unavailable";

    public const string UserMessage = "The MCP gateway connection could not be established. Try again shortly.";

    public GatewayConnectionUnavailableException() : base(UserMessage) { }
}