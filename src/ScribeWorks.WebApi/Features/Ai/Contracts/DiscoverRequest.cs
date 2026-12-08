namespace ScribeWorks.WebApi.Features.Ai.Contracts;

/// <summary>POST /api/settings/ai/discover (L3). Kind is local or custom.</summary>
public record DiscoverRequest(string Kind, string BaseUrl);
