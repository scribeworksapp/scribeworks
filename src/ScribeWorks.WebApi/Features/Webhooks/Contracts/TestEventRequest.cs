namespace ScribeWorks.WebApi.Features.Webhooks.Contracts;

/// <summary>Body of POST /api/webhooks/{id}/test (H3). Event is one of the six event types.</summary>
public record TestEventRequest(
    string Event);
