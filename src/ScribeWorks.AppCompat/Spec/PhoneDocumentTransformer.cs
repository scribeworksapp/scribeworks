using System.Text.Json.Nodes;
using Microsoft.AspNetCore.OpenApi;
using Microsoft.OpenApi;

namespace ScribeWorks.AppCompat.Spec;

// Final touches on the document: no servers, a title of its own, and "required" on request-only schemas limited to what the
// server really refuses to do without. A property the server accepts a request without must not be required, or adding one
// would look like a break.
public sealed class PhoneDocumentTransformer : IOpenApiDocumentTransformer
{
    public Task TransformAsync(OpenApiDocument document, OpenApiDocumentTransformerContext context, CancellationToken cancellationToken)
    {
        document.Info.Title = "ScribeWorks phone API";
        document.Servers?.Clear();

        var operations = document.Paths.SelectMany(p => p.Value.Operations!.Values).ToList();
        var inRequests = Reach(document, operations.SelectMany(o => o.RequestBody?.Content?.Values.Select(m => m.Schema) ?? []));
        var inReplies = Reach(document, operations.SelectMany(o => o.Responses!.Values.SelectMany(r => r.Content?.Values.Select(m => m.Schema) ?? [])));
        foreach (var (name, schema) in document.Components!.Schemas!)
        {
            if (schema is OpenApiSchema own && own.Extensions?.Remove(PhoneSchemaTransformer.OPTIONAL, out var marked) == true
                && inRequests.Contains(name) && !inReplies.Contains(name) && marked is JsonNodeExtension { Node: JsonArray optional })
            {
                foreach (var property in optional)
                {
                    own.Required?.Remove(property!.GetValue<string>());
                }
            }
        }

        // Schemas only a replaced description used (ASP.NET's FileResult and what it holds) don't belong in the document.
        var used = Reach(document, operations.SelectMany(Roots));
        foreach (var name in document.Components.Schemas.Keys.Where(name => !used.Contains(name)).ToList())
        {
            document.Components.Schemas.Remove(name);
        }

        return Task.CompletedTask;
    }

    private static IEnumerable<IOpenApiSchema?> Roots(OpenApiOperation operation)
        => (operation.RequestBody?.Content?.Values.Select(m => m.Schema) ?? [])
            .Concat(operation.Responses?.Values.SelectMany(r => r.Content?.Values.Select(m => m.Schema) ?? []) ?? [])
            .Concat(operation.Parameters?.Select(p => p.Schema) ?? []);

    // The names of the component schemas reachable from the given schemas.
    private static HashSet<string> Reach(OpenApiDocument document, IEnumerable<IOpenApiSchema?> roots)
    {
        var names = new HashSet<string>();
        var visited = new HashSet<IOpenApiSchema>(ReferenceEqualityComparer.Instance);
        var queue = new Queue<IOpenApiSchema?>(roots);
        while (queue.TryDequeue(out var schema))
        {
            if (schema == null || !visited.Add(schema))
            {
                continue;
            }

            if (schema is OpenApiSchemaReference reference)
            {
                if (names.Add(reference.Reference.Id!))
                {
                    queue.Enqueue(document.Components!.Schemas![reference.Reference.Id!]);
                }

                continue;
            }

            queue.Enqueue(schema.Items);
            queue.Enqueue(schema.AdditionalProperties);
            foreach (var next in (schema.Properties?.Values ?? []).Concat(schema.OneOf ?? []).Concat(schema.AnyOf ?? []).Concat(schema.AllOf ?? []))
            {
                queue.Enqueue(next);
            }
        }

        return names;
    }
}
