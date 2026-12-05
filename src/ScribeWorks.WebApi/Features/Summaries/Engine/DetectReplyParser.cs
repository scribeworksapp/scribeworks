using System.Text.Json;

namespace ScribeWorks.WebApi.Features.Summaries.Engine;

// Reads the model's reply to DetectPrompt: tolerates code fences and text around the JSON, ignores names that aren't
// candidates, and normalises the scores to sum 100. Empty when nothing usable is in the reply.
public static class DetectReplyParser
{
    // Candidate indexes with a whole-number score each, best first (ties keep candidate order), summing 100.
    public static IReadOnlyList<(int Index, int Score)> Parse(string reply, IReadOnlyList<DetectCandidate> candidates)
    {
        var raw = new double[candidates.Count];
        var seen = new bool[candidates.Count];
        foreach (var json in JsonCandidates(reply))
        {
            if (!TryRead(json, candidates, raw, seen))
            {
                continue;
            }

            return Normalise(raw, seen);
        }

        return [];
    }

    private static IEnumerable<string> JsonCandidates(string reply)
    {
        var objectStart = reply.IndexOf('{');
        var objectEnd = reply.LastIndexOf('}');
        if (objectStart >= 0 && objectEnd > objectStart)
        {
            yield return reply[objectStart..(objectEnd + 1)];
        }

        var arrayStart = reply.IndexOf('[');
        var arrayEnd = reply.LastIndexOf(']');
        if (arrayStart >= 0 && arrayEnd > arrayStart)
        {
            yield return reply[arrayStart..(arrayEnd + 1)];
        }
    }

    private static bool TryRead(string json, IReadOnlyList<DetectCandidate> candidates, double[] raw, bool[] seen)
    {
        try
        {
            using var document = JsonDocument.Parse(json);
            var root = document.RootElement;
            var list = root;
            if (root.ValueKind == JsonValueKind.Object)
            {
                root.TryGetProperty("candidates", out list);
            }

            if (list.ValueKind != JsonValueKind.Array)
            {
                return false;
            }

            foreach (var entry in list.EnumerateArray())
            {
                Add(entry, candidates, raw, seen);
            }

            return seen.Any(s => s);
        }
        catch (JsonException)
        {
            return false;
        }
    }

    private static void Add(JsonElement entry, IReadOnlyList<DetectCandidate> candidates, double[] raw, bool[] seen)
    {
        if (entry.ValueKind != JsonValueKind.Object
            || !entry.TryGetProperty("name", out var name) || name.ValueKind != JsonValueKind.String
            || !entry.TryGetProperty("score", out var score) || score.ValueKind != JsonValueKind.Number)
        {
            return;
        }

        var wanted = name.GetString()!.Trim();
        for (var i = 0; i < candidates.Count; i++)
        {
            if (!seen[i] && string.Equals(candidates[i].Name, wanted, StringComparison.OrdinalIgnoreCase))
            {
                seen[i] = true;
                raw[i] = Math.Max(0, score.GetDouble());
                return;
            }
        }
    }

    // Largest-remainder rounding so the whole numbers sum to exactly 100. All zero scores share it equally.
    private static List<(int Index, int Score)> Normalise(double[] raw, bool[] seen)
    {
        var indexes = Enumerable.Range(0, raw.Length).Where(i => seen[i]).ToList();
        var total = indexes.Sum(i => raw[i]);
        var shares = indexes.ToDictionary(i => i, i => total > 0 ? raw[i] * 100 / total : 100.0 / indexes.Count);
        var floors = indexes.ToDictionary(i => i, i => (int)Math.Floor(shares[i]));
        var left = 100 - floors.Values.Sum();
        foreach (var i in indexes.OrderByDescending(i => shares[i] - floors[i]).ThenBy(i => i).Take(left))
        {
            floors[i]++;
        }

        return indexes.OrderByDescending(i => floors[i]).ThenBy(i => i).Select(i => (i, floors[i])).ToList();
    }
}
