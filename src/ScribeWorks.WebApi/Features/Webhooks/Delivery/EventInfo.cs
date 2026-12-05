namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// One event type as the picker shows it. OffLabel and OffHint are set only when Available is false.
public sealed record EventInfo(string Type, string Description, bool Available, string? OffLabel, string? OffHint);
