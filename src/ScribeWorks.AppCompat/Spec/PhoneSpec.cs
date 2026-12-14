using System.Reflection;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.OpenApi;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.OpenApi;
using ScribeWorks.WebApi;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.AppCompat.Spec;

// Builds a host that has the controllers and nothing else: no database, no migrations, and it never listens. The OpenAPI
// generator reads the actions, and only those in the phone group are written.
public sealed class PhoneSpec(params Assembly[] controllerAssemblies) : IPhoneSpec
{
    private const string DOCUMENT = "phone";

    public PhoneSpec()
        : this(typeof(ApiMarker).Assembly)
    {
    }

    public async Task<string> GenerateAsync(CancellationToken ct)
    {
        var builder = WebApplication.CreateSlimBuilder();
        var mvc = builder.Services.AddControllers();
        foreach (var assembly in controllerAssemblies)
        {
            mvc.AddApplicationPart(assembly);
        }

        // The server's own JSON settings, except that a number is never a string: otherwise every number is "integer or string".
        builder.Services.ConfigureHttpJsonOptions(options =>
        {
            options.SerializerOptions.NumberHandling = JsonNumberHandling.Strict;
            options.SerializerOptions.Converters.Add(new JsonStringEnumConverter());
        });
        builder.Services.AddOpenApi(DOCUMENT, options =>
        {
            options.ShouldInclude = description => description.GroupName == PhoneApi.GROUP;
            options.AddOperationTransformer(new PhoneOperationTransformer());
            options.AddSchemaTransformer(new PhoneSchemaTransformer());
            options.AddDocumentTransformer(new PhoneDocumentTransformer());
        });

        await using var app = builder.Build();
        var provider = app.Services.GetRequiredKeyedService<IOpenApiDocumentProvider>(DOCUMENT);
        var document = await provider.GetOpenApiDocumentAsync(ct);
        return await document.SerializeAsJsonAsync(OpenApiSpecVersion.OpenApi3_1, ct) + "\n";
    }
}
