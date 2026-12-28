using System.Text.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Cleanup.Engine;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.Vocabulary;

namespace Scr1759.Runner;

public static class Program
{
    private static readonly JsonSerializerOptions Read = new() { PropertyNameCaseInsensitive = true };

    public static int Main(string[] args)
    {
        try
        {
            if (args.Length != 3)
            {
                throw new UsageException("usage: Runner <join|guard|prompt> <in.json> <out.json>");
            }
            var (command, input, output) = (args[0], args[1], args[2]);
            if (!File.Exists(input))
            {
                throw new UsageException($"input file not found: {input}");
            }
            JsonNode root;
            try
            {
                root = JsonNode.Parse(File.ReadAllText(input)) ?? throw new UsageException("input is null");
            }
            catch (JsonException e)
            {
                throw new UsageException($"input is not valid JSON: {e.Message}");
            }
            JsonNode result = command switch
            {
                "join" => RunJoin(root),
                "guard" => RunGuard(root),
                "prompt" => RunPrompt(root),
                _ => throw new UsageException($"unknown command '{command}' (join, guard or prompt)"),
            };
            // Written last, so a failure leaves no output file.
            File.WriteAllText(output, result.ToJsonString());
            return 0;
        }
        catch (Exception e) when (e is UsageException or JsonException or InvalidOperationException or KeyNotFoundException or FormatException)
        {
            Console.Error.WriteLine($"error: {e.Message}");
            return 1;
        }
    }

    private static JsonNode RunJoin(JsonNode root)
    {
        var cases = new JsonArray();
        foreach (var item in root.AsArray())
        {
            var windows = item!["windows"]!.AsArray().Select(w => new SpeakerJoin.WindowResult(
                (int)w!["index"]!,
                w["turns"]!.AsArray().Select(t => new SpeakerJoin.WindowTurn((int)t!["startMs"]!, (int)t["endMs"]!, (int)t["local"]!)).ToList(),
                w["speakers"]!.AsArray().Select(s => new SpeakerJoin.WindowSpeaker(
                    (int)s!["local"]!,
                    s["centroid"] is JsonArray c ? c.Select(x => (double)x!).ToArray() : null,
                    (int)s["speechMs"]!)).ToList())).ToList();
            var o = item["options"] ?? throw new UsageException("join: missing 'options'");
            var options = o is JsonValue && (string?)o == "default"
                ? SpeakerJoin.JoinOptions.Default(null)
                : new SpeakerJoin.JoinOptions((double)o["threshold"]!, (int?)o["numClusters"], (double)o["minShare"]!, (double)o["minSeconds"]!,
                    (double)o["apartSeconds"]!, (double)o["apartThreshold"]!);
            var joined = SpeakerJoin.Join(windows, options);
            var speakerOf = new JsonObject();
            foreach (var pair in joined.SpeakerOf.OrderBy(p => p.Key.Window).ThenBy(p => p.Key.Local))
            {
                speakerOf[$"{pair.Key.Window}:{pair.Key.Local}"] = pair.Value;
            }
            cases.Add(new JsonObject
            {
                ["turns"] = new JsonArray(joined.Turns.Select(t => (JsonNode)new JsonObject
                {
                    ["startMs"] = t.StartMs, ["endMs"] = t.EndMs, ["speaker"] = t.Speaker,
                }).ToArray()),
                ["count"] = joined.Count,
                ["speakerOf"] = speakerOf,
            });
        }
        return cases;
    }

    private static JsonNode RunGuard(JsonNode root)
    {
        var name = (string?)root["guard"] ?? throw new UsageException("guard: missing 'guard'");
        var guards = typeof(Program).Assembly.GetTypes()
            .Where(t => typeof(IGuard).IsAssignableFrom(t) && t is { IsClass: true, IsAbstract: false })
            .Select(t => (IGuard)Activator.CreateInstance(t)!)
            .ToList();
        var guard = guards.SingleOrDefault(g => g.Name == name)
            ?? throw new UsageException($"unknown guard '{name}' (known: {string.Join(", ", guards.Select(g => g.Name).Order())})");
        var options = JsonSerializer.SerializeToElement(root["options"] ?? new JsonObject());
        var results = new JsonArray();
        var at = 0;
        foreach (var c in root["cases"]!.AsArray())
        {
            // Errors name the case by position, never by its text.
            var mode = ParseMode(Field(c, "mode", at));
            var (keep, reason) = guard.Judge(Field(c, "raw", at), Field(c, "clean", at), mode, options);
            at++;
            results.Add(new JsonObject { ["id"] = c!["id"]?.DeepClone(), ["keep"] = keep, ["reason"] = reason });
        }
        return results;
    }

    private static JsonNode RunPrompt(JsonNode root)
    {
        var results = new JsonArray();
        foreach (var part in root.AsArray())
        {
            var mode = ParseMode((string)part!["mode"]!);
            var segments = part["lines"]!.AsArray()
                .Select(l => new RawSegment((int)l!["index"]!, 0, 0, (string)l["text"]!)).ToList();
            var messages = CleanupPrompt.Messages(mode, MergedVocabulary.Empty, segments);
            results.Add(new JsonObject
            {
                ["id"] = part["id"]?.DeepClone(),
                ["messages"] = new JsonArray(messages.Select(m => (JsonNode)new JsonObject
                {
                    ["role"] = m.Role.ToString().ToLowerInvariant(), ["content"] = m.Content,
                }).ToArray()),
            });
        }
        return results;
    }

    private static string Field(JsonNode? item, string name, int at)
        => (string?)item?[name] ?? throw new UsageException($"guard case {at}: missing '{name}'");

    private static CleanupMode ParseMode(string text)
        => Enum.TryParse<CleanupMode>(text, true, out var mode) && Enum.IsDefined(mode) && !int.TryParse(text, out _)
            ? mode
            : throw new UsageException($"unknown mode '{text}' (Verbatim, Light or Polished)");

    private sealed class UsageException(string message) : Exception(message);
}
