using System.Text.Json;

namespace ScribeWorks.AppCompat.Journeys;

// The last line a journey file prints (src/contracts/app-compat/journey-report.json).
public sealed record JourneyReport(int Protocol, string App, IReadOnlyList<JourneyStep> Steps)
{
    public const int SUPPORTED_PROTOCOL = 1;

    public const string OLDER_SERVER_DETAIL = "older server";

    public IEnumerable<JourneyStep> Failed => Steps.Where(s => !s.Ok);

    // A new field is only ever added (K5), so unknown ones are ignored. A line that is not a report throws a JsonException.
    public static JourneyReport Parse(string line)
    {
        using var document = JsonDocument.Parse(line);
        var root = document.RootElement;
        var protocol = root.GetProperty("protocol").GetInt32();
        if (protocol != SUPPORTED_PROTOCOL)
        {
            return new JourneyReport(protocol, "", []);
        }

        var steps = root.GetProperty("steps").EnumerateArray().Select(ParseStep).ToList();
        return new JourneyReport(protocol, root.GetProperty("app").GetString() ?? "", steps);
    }

    private static JourneyStep ParseStep(JsonElement step)
    {
        var calls = step.GetProperty("calls").EnumerateArray()
            .Select(c => new JourneyCall(c.GetProperty("method").GetString() ?? "", c.GetProperty("path").GetString() ?? "", c.GetProperty("status").GetInt32()))
            .ToList();
        var detail = step.TryGetProperty("detail", out var d) && d.ValueKind == JsonValueKind.String ? d.GetString() : null;
        return new JourneyStep(step.GetProperty("name").GetString() ?? "", step.GetProperty("ok").GetBoolean(), detail, calls);
    }
}
