using System.Reflection;
using Microsoft.AspNetCore.Mvc.Controllers;
using Microsoft.AspNetCore.OpenApi;
using Microsoft.OpenApi;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.AppCompat.Spec;

// A streamed body has no model, so the generator leaves it out: [StreamedBody] lists its media types. Any other body is JSON, and
// only JSON: the generator lists each JSON body under three media types, so each break would be reported three times.
public sealed class PhoneOperationTransformer : IOpenApiOperationTransformer
{
    private const string JSON = "application/json";

    public Task TransformAsync(OpenApiOperation operation, OpenApiOperationTransformerContext context, CancellationToken cancellationToken)
    {
        var streamed = (context.Description.ActionDescriptor as ControllerActionDescriptor)?.MethodInfo.GetCustomAttribute<StreamedBodyAttribute>();
        if (streamed != null)
        {
            operation.RequestBody = new OpenApiRequestBody
            {
                Required = true,
                Content = streamed.MediaTypes.ToDictionary(
                    type => type,
                    _ => new OpenApiMediaType { Schema = new OpenApiSchema { Type = JsonSchemaType.String, Format = "binary" } }),
            };
        }
        else if (operation.RequestBody?.Content is { } content)
        {
            foreach (var other in content.Keys.Where(type => type != JSON).ToList())
            {
                content.Remove(other);
            }
        }

        return Task.CompletedTask;
    }
}
