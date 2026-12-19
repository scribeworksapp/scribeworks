namespace ScribeWorks.WebApi.Features.Tags;

// A tag as the model is offered it: only tags with a description.
public sealed record TagOption(Guid Id, string Name, string Description);
