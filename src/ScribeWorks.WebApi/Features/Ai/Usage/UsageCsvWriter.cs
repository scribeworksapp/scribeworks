using System.Globalization;
using System.Text;
using ScribeWorks.WebApi.Features.Ai.Contracts;

namespace ScribeWorks.WebApi.Features.Ai.Usage;

// The CSV of GET /api/settings/usage.csv: one row per call, with the columns of UsageCsv.HEADER.
public static class UsageCsvWriter
{
    public static string Write(IEnumerable<UsageCall> calls, IReadOnlyDictionary<Guid, string> people)
    {
        var text = new StringBuilder(UsageCsv.HEADER).Append('\n');
        foreach (var call in calls.OrderBy(c => c.At))
        {
            var person = call.PersonId is { } id && people.TryGetValue(id, out var name) ? name : string.Empty;
            text.AppendJoin(',',
                call.At.UtcDateTime.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture),
                call.RecordingId?.ToString() ?? string.Empty,
                Lower(call.Task),
                Lower(call.Kind),
                Cell(person),
                Cell(call.ProviderName),
                Cell(call.ModelId),
                Lower(call.Where),
                call.InputTokens.ToString(CultureInfo.InvariantCulture),
                call.OutputTokens.ToString(CultureInfo.InvariantCulture),
                call.CostUsd?.ToString("0.########", CultureInfo.InvariantCulture) ?? string.Empty,
                Lower(call.CostSource),
                call.ByFallback ? "true" : "false",
                call.AudioMs?.ToString(CultureInfo.InvariantCulture) ?? string.Empty).Append('\n');
        }

        return text.ToString();
    }

    private static string Lower(Enum value) => value.ToString().ToLowerInvariant();

    // Quotes a cell that holds a comma, quote or line break, and defuses one a spreadsheet would read as a formula.
    private static string Cell(string value)
    {
        if (value.Length > 0 && value[0] is '=' or '+' or '-' or '@')
        {
            value = "'" + value;
        }

        return value.IndexOfAny([',', '"', '\n', '\r']) < 0 ? value : "\"" + value.Replace("\"", "\"\"") + "\"";
    }
}
