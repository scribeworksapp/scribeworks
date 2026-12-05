namespace ScribeWorks.WebApi.Features.Summaries.Contracts;

/// <summary>The "Not sure · used General" banner: the message with the two percentages, and the two top templates as choices.</summary>
public record NotSureView(string Message, IReadOnlyList<NotSureChoice> Choices);
