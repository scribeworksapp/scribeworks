namespace ScribeWorks.WebApi.Features.SummaryTemplates.Contracts;

// One section of a template in the editor (W15): the ## heading and its one-line instruction. Used in the editor view and in the save request.
public sealed record TemplateSection(string Heading, string Instruction);
