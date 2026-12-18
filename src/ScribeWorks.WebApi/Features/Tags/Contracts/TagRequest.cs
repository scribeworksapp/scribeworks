namespace ScribeWorks.WebApi.Features.Tags.Contracts;

// POST and PUT /api/tags (C2). Text is trimmed and runs of white space become one space before any check.
public sealed record TagRequest(string? Name, string? Description, string? Colour);
