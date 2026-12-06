namespace ScribeWorks.WebApi.Features.Summaries.Contracts;

/// <summary>The template a summary was made with, as the card shows it. Label is the name plus how it was chosen, such as "Meeting · detected".</summary>
public record SummaryTemplateRef(Guid Id, string Name, string Label);
