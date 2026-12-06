using ScribeWorks.WebApi.Features.Summaries.Data;

namespace ScribeWorks.WebApi.Features.Accounts;

// A person who has signed in with Google. People are never hard-deleted.
public class User
{
    public Guid Id { get; set; }

    public required string Email { get; set; }

    public required string Name { get; set; }

    public string? PhotoUrl { get; set; }

    public UserState State { get; set; } = UserState.Pending;

    public bool IsAdmin { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    // Their summary default: a fixed template or Detect. Null mode means they haven't chosen, so the server's default applies.
    public SummaryMode? SummaryMode { get; set; }

    public Guid? SummaryTemplateId { get; set; }
}
