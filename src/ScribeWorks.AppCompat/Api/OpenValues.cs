using System.Text.Json;
using System.Text.Json.Nodes;

namespace ScribeWorks.AppCompat.Api;

// K10: the properties a release lists in app-open-values.json may gain a value. OasDelta allows that on x-extensible-enum, so
// the release's own copy of the document gets that marker there. The new document is never changed.
public static class OpenValues
{
    public const string PATH = "src/contracts/app-open-values.json";

    private const string SCHEMA_PREFIX = "#/components/schemas/";

    public static IReadOnlyList<OpenValueEntry> Parse(string json)
    {
        try
        {
            var open = JsonNode.Parse(json)?["open"]?.AsObject();
            return open == null
                ? []
                : open.SelectMany(group => group.Value!.AsArray().Select(item => ParseEntry(item!.GetValue<string>()))).Distinct().ToList();
        }
        catch (Exception e) when (e is JsonException or InvalidOperationException or FormatException or NullReferenceException)
        {
            throw new ApiCheckCannotRunException($"{PATH} could not be read: {e.Message}", e);
        }
    }

    // An entry the checkout's document doesn't have, or one a request uses, can't be trusted: returns what is wrong with each.
    public static IReadOnlyList<string> Problems(IEnumerable<OpenValueEntry> entries, JsonNode newDocument)
    {
        var usedByRequests = SchemasUsedByRequests(newDocument);
        var problems = new List<string>();
        foreach (var entry in entries)
        {
            var property = newDocument["components"]?["schemas"]?[entry.Schema]?["properties"]?[entry.Property];
            if (property == null)
            {
                problems.Add($"{entry} is not in the current document.");
            }
            else if (usedByRequests.Contains(entry.Schema) || ReachedSchemas(newDocument, property).Any(usedByRequests.Contains))
            {
                problems.Add($"{entry} is used by a request, and the app sends its values.");
            }
        }

        return problems;
    }

    public static void MarkOpen(JsonNode oldDocument, IEnumerable<OpenValueEntry> entries)
    {
        foreach (var entry in entries)
        {
            var property = oldDocument["components"]?["schemas"]?[entry.Schema]?["properties"]?[entry.Property];
            if (property != null)
            {
                MarkEnums(oldDocument, property, []);
            }
        }
    }

    private static OpenValueEntry ParseEntry(string text)
    {
        var dot = text.IndexOf('.', StringComparison.Ordinal);
        if (dot < 1 || dot == text.Length - 1)
        {
            throw new ApiCheckCannotRunException($"{PATH}: '{text}' should be Schema.property.");
        }

        return new OpenValueEntry(text[..dot], text[(dot + 1)..]);
    }

    // Finds the enum behind a property: on it, on an array's items, or in a schema it points to.
    private static void MarkEnums(JsonNode document, JsonNode node, HashSet<string> seen)
    {
        if (node is not JsonObject schema)
        {
            return;
        }

        if (schema["enum"] is JsonArray values)
        {
            var kept = new JsonArray(values.Where(v => v != null).Select(v => v!.DeepClone()).ToArray());
            schema.Remove("enum");
            schema["x-extensible-enum"] = kept;
            return;
        }

        if (schema["$ref"]?.GetValue<string>() is { } reference
            && reference.StartsWith(SCHEMA_PREFIX, StringComparison.Ordinal)
            && seen.Add(reference))
        {
            MarkEnums(document, document["components"]?["schemas"]?[reference[SCHEMA_PREFIX.Length..]] ?? new JsonObject(), seen);
        }

        foreach (var key in new[] { "items", "allOf", "oneOf", "anyOf" })
        {
            foreach (var child in Children(schema[key]))
            {
                MarkEnums(document, child, seen);
            }
        }
    }

    // The shared schemas MarkEnums would change for a property: the ones it reaches by $ref before an enum.
    private static HashSet<string> ReachedSchemas(JsonNode document, JsonNode property)
    {
        var reached = new HashSet<string>(StringComparer.Ordinal);
        var queue = new Queue<JsonNode>();
        queue.Enqueue(property);
        while (queue.Count > 0)
        {
            if (queue.Dequeue() is not JsonObject schema || schema["enum"] is JsonArray)
            {
                continue;
            }

            if (schema["$ref"]?.GetValue<string>() is { } reference
                && reference.StartsWith(SCHEMA_PREFIX, StringComparison.Ordinal))
            {
                var name = reference[SCHEMA_PREFIX.Length..];
                if (reached.Add(name) && document["components"]?["schemas"]?[name] is { } target)
                {
                    queue.Enqueue(target);
                }
            }

            foreach (var key in new[] { "items", "allOf", "oneOf", "anyOf" })
            {
                foreach (var child in Children(schema[key]))
                {
                    queue.Enqueue(child);
                }
            }
        }

        return reached;
    }

    private static IEnumerable<JsonNode> Children(JsonNode? node) => node switch
    {
        JsonArray array => array.OfType<JsonNode>(),
        JsonObject => [node],
        _ => [],
    };

    private static HashSet<string> SchemasUsedByRequests(JsonNode document)
    {
        var used = new HashSet<string>(StringComparer.Ordinal);
        var queue = new Queue<JsonNode>();
        var operations = (document["paths"]?.AsObject() ?? new JsonObject())
            .SelectMany(path => path.Value?.AsObject() ?? new JsonObject())
            .Select(operation => operation.Value);
        foreach (var part in operations.SelectMany(operation => new[] { operation?["requestBody"], operation?["parameters"] }).OfType<JsonNode>())
        {
            queue.Enqueue(part);
        }

        while (queue.Count > 0)
        {
            var node = queue.Dequeue();
            switch (node)
            {
                case JsonObject obj:
                    foreach (var child in obj)
                    {
                        if (child.Key == "$ref" && child.Value?.GetValue<string>() is { } reference
                            && reference.StartsWith(SCHEMA_PREFIX, StringComparison.Ordinal))
                        {
                            var name = reference[SCHEMA_PREFIX.Length..];
                            if (used.Add(name) && document["components"]?["schemas"]?[name] is { } target)
                            {
                                queue.Enqueue(target);
                            }
                        }
                        else if (child.Value != null)
                        {
                            queue.Enqueue(child.Value);
                        }
                    }

                    break;
                case JsonArray array:
                    foreach (var item in array.OfType<JsonNode>())
                    {
                        queue.Enqueue(item);
                    }

                    break;
            }
        }

        return used;
    }
}
