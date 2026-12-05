namespace ScribeWorks.WebApi.Features.Webhooks.Contracts;

/// <summary>One request header of a delivery (H4); Highlight marks the signature.</summary>
public record HeaderView(
    string Name,
    string Value,
    bool Highlight);
