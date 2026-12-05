#pragma warning disable S1135 // The TODO below is the marker for the task that replaces this stub.
using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Summaries.Engine;
using ScribeWorks.WebApi.Features.Summaries.Templates;

namespace ScribeWorks.WebApi.Features.Summaries.Stubs;

// TODO: replace with a catalog over the SummaryTemplates table (server and personal templates, with edits to built-ins).
// Until then the built-ins come from code, with an id made from the key so it is stable.
[RegisterSingleton(For = typeof(ITemplateCatalog))]
public sealed class StubTemplateCatalog : ITemplateCatalog
{
    private static readonly IReadOnlyList<TemplateSpec> _specs =
        [.. BuiltInTemplates.All.Select(t => new TemplateSpec(IdOf(t.Key), t.Name, t.ContentVersion, t.WhenToUse, t.Instructions, t.InDetect, t.Sections))];

    public Task<IReadOnlyList<TemplateSpec>> UsableByAsync(Guid userId, CancellationToken cancellationToken) => Task.FromResult(_specs);

    public Task<TemplateSpec?> FindAsync(Guid templateId, Guid userId, CancellationToken cancellationToken)
        => Task.FromResult(_specs.FirstOrDefault(s => s.Id == templateId));

    public Task<TemplateSpec> GetGeneralAsync(CancellationToken cancellationToken)
        => Task.FromResult(_specs.Single(s => s.Id == IdOf(BuiltInTemplates.GENERAL)));

    private static Guid IdOf(string key)
        => new(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes($"summary-template:{key}")).AsSpan(0, 16));
}
