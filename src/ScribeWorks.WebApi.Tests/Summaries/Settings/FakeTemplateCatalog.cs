using ScribeWorks.WebApi.Features.Summaries.Engine;
using ScribeWorks.WebApi.Features.Summaries.Templates;

namespace ScribeWorks.WebApi.Tests.Summaries.Settings;

// A test double for the template seam this task doesn't own: the six built-ins, under the ids the test seeded for them.
public sealed class FakeTemplateCatalog : ITemplateCatalog
{
    public IReadOnlyList<TemplateSpec> Specs { get; private set; } = [];

    public void Use(IReadOnlyDictionary<string, Guid> idsByKey)
        => Specs = [.. BuiltInTemplates.All.Select(t => new TemplateSpec(idsByKey[t.Key], t.Name, t.ContentVersion, t.WhenToUse, t.Instructions, t.InDetect, t.Sections))];

    public Task<IReadOnlyList<TemplateSpec>> UsableByAsync(Guid userId, CancellationToken cancellationToken) => Task.FromResult(Specs);

    public Task<TemplateSpec?> FindAsync(Guid templateId, Guid userId, CancellationToken cancellationToken)
        => Task.FromResult(Specs.FirstOrDefault(s => s.Id == templateId));

    public Task<TemplateSpec> GetGeneralAsync(CancellationToken cancellationToken) => Task.FromResult(Specs.Single(s => s.Name == "General"));
}
