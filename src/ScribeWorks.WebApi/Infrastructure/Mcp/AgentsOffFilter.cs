using ScribeWorks.WebApi.Features.Agents.Settings;

namespace ScribeWorks.WebApi.Infrastructure.Mcp;

// The endpoint filter on /mcp: while an admin has the server's agent switch off (D6, S12), every request that got past
// authentication is refused with HTTP 403 { error, message }. Connections are kept. An MCP call filter can't answer with an
// HTTP status, so this sits on the endpoint.
public sealed class AgentsOffFilter : IEndpointFilter
{
    public const string ERROR = "agents_off";

    public const string MESSAGE = "Agent access is off on this server. An admin turned it off.";

    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        if (await context.HttpContext.RequestServices.GetRequiredService<IAgentAccessSwitch>().IsOnAsync())
        {
            return await next(context);
        }
        return Results.Json(new AgentsOffBody(ERROR, MESSAGE), statusCode: StatusCodes.Status403Forbidden);
    }

    private sealed record AgentsOffBody(string Error, string Message);
}
