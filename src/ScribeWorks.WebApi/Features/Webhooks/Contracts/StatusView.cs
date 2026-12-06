namespace ScribeWorks.WebApi.Features.Webhooks.Contracts;

/// <summary>Status pill (H0): Kind is the machine word, Label the words shown.</summary>
public record StatusView(
    string Kind,
    string Label);
