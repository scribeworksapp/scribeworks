namespace ScribeWorks.WebApi.Features.Live;

// The person's own account changed (approved or rejected), so they re-read /api/me. Not sealed: System.Text.Json refuses
// polymorphism on sealed types.
public record AccountChanged : LiveEvent;
