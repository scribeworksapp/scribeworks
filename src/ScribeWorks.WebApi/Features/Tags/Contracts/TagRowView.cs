namespace ScribeWorks.WebApi.Features.Tags.Contracts;

// Recordings counts the person's own recordings that aren't deleted and have the tag.
public sealed record TagRowView(Guid Id, string Name, string Description, string Colour, int Recordings);
