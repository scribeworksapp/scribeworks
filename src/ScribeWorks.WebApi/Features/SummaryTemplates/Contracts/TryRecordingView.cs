namespace ScribeWorks.WebApi.Features.SummaryTemplates.Contracts;

// A recording Try it can run on (W15).
public sealed record TryRecordingView(Guid Id, string Title, string RecordedLabel);
