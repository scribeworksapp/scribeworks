using System.Reflection;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.OpenApi;
using Microsoft.OpenApi;

namespace ScribeWorks.AppCompat.Spec;

// The contract records put their limits on constructor parameters, which the generator doesn't read. This copies them onto the
// schema, and notes which properties the server wouldn't refuse a request without (see PhoneDocumentTransformer).
public sealed class PhoneSchemaTransformer : IOpenApiSchemaTransformer
{
    public const string OPTIONAL = "x-appcompat-optional";

    public Task TransformAsync(OpenApiSchema schema, OpenApiSchemaTransformerContext context, CancellationToken cancellationToken)
    {
        if (context.JsonPropertyInfo != null || schema.Properties is not { Count: > 0 })
        {
            return Task.CompletedTask;
        }

        var constructor = context.JsonTypeInfo.Type.GetConstructors().OrderByDescending(c => c.GetParameters().Length).FirstOrDefault();
        var optional = new JsonArray();
        foreach (var property in context.JsonTypeInfo.Properties)
        {
            var parameter = constructor?.GetParameters().FirstOrDefault(p => string.Equals(p.Name, property.Name, StringComparison.OrdinalIgnoreCase));
            if (parameter == null || !schema.Properties.TryGetValue(property.Name, out var member) || member is not OpenApiSchema target)
            {
                continue;
            }

            if (!ParameterLimits.IsRefused(parameter, property.IsRequired))
            {
                optional.Add(property.Name);
            }

            ParameterLimits.Apply(parameter, target);
        }

        if (optional.Count > 0)
        {
            (schema.Extensions ??= new Dictionary<string, IOpenApiExtension>())[OPTIONAL] = new JsonNodeExtension(optional);
        }

        return Task.CompletedTask;
    }
}
