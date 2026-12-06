namespace ScribeWorks.WebApi.Features.Agents.Activity;

// How a tool call ended, stored by name.
public enum AgentActivityResult
{
    Ok,
    NotAllowed,
    NotFound,
    Failed,
}
