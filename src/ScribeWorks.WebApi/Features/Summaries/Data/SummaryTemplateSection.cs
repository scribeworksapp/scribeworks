namespace ScribeWorks.WebApi.Features.Summaries.Data;

// One section of a template, in order. Position starts at 0.
public class SummaryTemplateSection
{
    public Guid TemplateId { get; set; }

    public int Position { get; set; }

    public required string Heading { get; set; }

    public required string Instruction { get; set; }
}
