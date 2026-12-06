namespace ScribeWorks.WebApi.Features.Agents.Activity;

// One tool call, in the person's own activity log (D7). Target is a title, a query count or a rename, never transcript text.
public class AgentActivity
{
    public const int TARGET_MAX = 300;

    public Guid Id { get; set; }

    public Guid UserId { get; set; }

    public Guid ConnectionId { get; set; }

    public required string ClientName { get; set; }

    public required string Tool { get; set; }

    public Guid? RecordingId { get; set; }

    public required string Target { get; set; }

    public AgentActivityResult Result { get; set; }

    public DateTimeOffset At { get; set; }
}
