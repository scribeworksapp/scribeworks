namespace ScribeWorks.WebApi.Infrastructure.Mcp;

// On a tool method: the agent's token must hold this scope, or the call is refused with McpToolErrors.NOT_ALLOWED_TO_RENAME
// before the tool body runs (RequiredScopeFilter).
[AttributeUsage(AttributeTargets.Method)]
public sealed class RequiresScopeAttribute(string scope) : Attribute
{
    public string Scope { get; } = scope;
}
