using ScribeWorks.WebApi.Features.SummaryTemplates.Contracts;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.SummaryTemplates;

// A save request that passed the rules (C4), trimmed. Scope is true for server.
public sealed record TemplateInput(string Name, bool Server, string WhenToUse, bool InDetect, IReadOnlyList<TemplateSection> Sections, string Instructions)
{
    public const int NAME_MAX = 60;
    public const int SECTIONS_MAX = 12;
    public const int HEADING_MAX = 60;
    public const int INSTRUCTION_MAX = 500;
    public const int WHEN_TO_USE_MAX = 500;
    public const int INSTRUCTIONS_MAX = 4000;

    // Throws BadRequestException with the field the message is about.
    public static TemplateInput From(SaveTemplateRequest request)
    {
        var name = (request.Name ?? "").Trim();
        if (name.Length == 0)
        {
            throw new BadRequestException("A template needs a name.", "name");
        }
        if (name.Length > NAME_MAX)
        {
            throw new BadRequestException($"Keep the name to {NAME_MAX} characters.", "name");
        }

        var scope = (request.Scope ?? "").Trim();
        if (scope is not (TemplateKinds.SERVER or TemplateKinds.PERSONAL))
        {
            throw new BadRequestException("Scope must be server or personal.", "scope");
        }

        var whenToUse = (request.WhenToUse ?? "").Trim();
        if (whenToUse.Length == 0)
        {
            throw new BadRequestException("Say when to use this template: Detect reads it to choose.", "whenToUse");
        }
        if (whenToUse.Length > WHEN_TO_USE_MAX)
        {
            throw new BadRequestException($"Keep \"when to use it\" to {WHEN_TO_USE_MAX} characters.", "whenToUse");
        }

        var instructions = (request.Instructions ?? "").Trim();
        if (instructions.Length > INSTRUCTIONS_MAX)
        {
            throw new BadRequestException($"Keep the instructions to {INSTRUCTIONS_MAX:N0} characters.", "instructions");
        }

        return new TemplateInput(name, scope == TemplateKinds.SERVER, whenToUse, request.InDetect, CleanSections(request.Sections), instructions);
    }

    private static List<TemplateSection> CleanSections(IReadOnlyList<TemplateSection>? sections)
    {
        if (sections == null || sections.Count == 0)
        {
            throw new BadRequestException("A template needs at least one section.", "sections");
        }
        if (sections.Count > SECTIONS_MAX)
        {
            throw new BadRequestException($"A template can have at most {SECTIONS_MAX} sections.", "sections");
        }

        var clean = new List<TemplateSection>();
        foreach (var section in sections)
        {
            var heading = (section?.Heading ?? "").Trim();
            var instruction = (section?.Instruction ?? "").Trim();
            if (heading.Length == 0 || heading.Length > HEADING_MAX || heading.Contains('\n') || heading.Contains('\r'))
            {
                throw new BadRequestException($"Each section needs a one-line heading of up to {HEADING_MAX} characters.", "sections");
            }
            if (instruction.Length > INSTRUCTION_MAX)
            {
                throw new BadRequestException($"Keep each section's instruction to {INSTRUCTION_MAX} characters.", "sections");
            }
            if (clean.Any(c => c.Heading.Equals(heading, StringComparison.OrdinalIgnoreCase)))
            {
                throw new BadRequestException($"Two sections are called \"{heading}\". Section names must be different.", "sections");
            }
            clean.Add(new TemplateSection(heading, instruction));
        }
        return clean;
    }
}
