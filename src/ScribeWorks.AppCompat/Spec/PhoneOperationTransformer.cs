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

    private const string FILE_RESULT = "FileResult";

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

        foreach (var response in operation.Responses?.Values.ToList() ?? [])
        {
            DescribeFileReply(response);
        }

        return Task.CompletedTask;
    }

    // A file reply is raw bytes under the media types the action produces, not ASP.NET's FileResult object. Every other reply
    // of the action is JSON: [Produces] lists the same media types for the error replies too.
    private static void DescribeFileReply(IOpenApiResponse response)
    {
        if (response.Content is not { Count: > 0 } content)
        {
            return;
        }

        var isFile = content.Values.Any(m => m.Schema is OpenApiSchemaReference { Reference.Id: FILE_RESULT });
        if (isFile)
        {
            foreach (var type in content.Keys.Where(type => type == JSON).ToList())
            {
                content.Remove(type);
            }

            foreach (var type in content.Keys.ToList())
            {
                content[type] = new OpenApiMediaType { Schema = new OpenApiSchema { Type = JsonSchemaType.String, Format = "binary" } };
            }
        }
        else if (content.Keys.Any(type => type != JSON))
        {
            var schema = content.Where(c => c.Key != JSON).Select(c => c.Value.Schema).FirstOrDefault(s => s != null);
            content.Clear();
            content[JSON] = new OpenApiMediaType { Schema = schema };
        }
    }
}
