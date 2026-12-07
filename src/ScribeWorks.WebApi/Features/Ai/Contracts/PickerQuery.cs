namespace ScribeWorks.WebApi.Features.Ai.Contracts;

/// <summary>The query string of GET /api/settings/ai/models (L4). Where is local or cloud; Sort is cheapest, name or context.</summary>
public record PickerQuery(string? Task, string? Q, string? Where, int? MinContext, Guid? Provider, string? Sort);
