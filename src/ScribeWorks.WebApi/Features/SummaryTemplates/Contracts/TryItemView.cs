namespace ScribeWorks.WebApi.Features.SummaryTemplates.Contracts;

// One bullet of a Try it result. Same fields as C1's items; this copy is owned by the templates contract.
public sealed record TryItemView(string Text, string? Owner, bool NoOwnerSaid, long? AtMs, string? AtLabel);
