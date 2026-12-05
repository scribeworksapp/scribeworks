namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// A sealed fetch token and the moment it stops working.
public sealed record FetchLink(string Token, DateTimeOffset ExpiresAt);
