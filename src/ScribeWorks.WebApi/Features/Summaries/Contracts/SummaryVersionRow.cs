namespace ScribeWorks.WebApi.Features.Summaries.Contracts;

/// <summary>One line of History. Label is the template and why it was made ("Meeting · after upload", "Edited by hand"); ByLabel is the model or the person.</summary>
public record SummaryVersionRow(int Number, string Label, string ByLabel, string MadeLabel, bool IsCurrent, string PreviewMarkdown);
