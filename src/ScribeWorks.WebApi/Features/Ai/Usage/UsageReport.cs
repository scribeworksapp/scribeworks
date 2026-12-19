using System.Globalization;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Contracts;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Labels;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Ai.Settings;
using ScribeWorks.WebApi.Features.Transcription.Data;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Ai.Usage;

// Tokens and cost by month, task and person (L6). An admin sees every call on the server. A member sees the calls on their own
// recordings, never another person's, and no person table (D3). Calls are grouped in memory: a server holds a few thousand a month.
[RegisterPerRequest(For = typeof(IUsageReport))]
public class UsageReport(AppDbContext db, ICurrentUser currentUser, IAiCaller caller, TimeProvider clock) : IUsageReport
{
    private const int MONTHS_SHOWN = 12;
    private const string MONTH_FORMAT = "yyyy-MM";
    private const string NO_COST = "$0.00";
    private const string NONE = "—";
    private const string FOOTNOTE = "Cost is what each provider reported per call. Local models report tokens only. Custom endpoints show cost only if you entered prices.";

    public async Task<UsageView> GetAsync(string? month)
    {
        var selected = SelectedMonth(month);
        var window = Window(selected);
        var scope = await ScopeAsync(window[0], window[^1].AddMonths(1));
        var inMonth = scope.Calls.Where(c => MonthOf(c.At) == selected).ToList();
        var isAdmin = caller.IsAdmin;

        return new UsageView(
            isAdmin ? "server" : "mine",
            Key(selected),
            Name(selected),
            Months(window, selected, scope.Calls),
            Cards(inMonth, isAdmin),
            ByTask(inMonth),
            isAdmin ? ByPerson(inMonth, scope.People) : [],
            FOOTNOTE);
    }

    public async Task<string> CsvAsync(string? month)
    {
        var selected = SelectedMonth(month);
        var scope = await ScopeAsync(selected, selected.AddMonths(1));
        return UsageCsvWriter.Write(scope.Calls.Where(c => MonthOf(c.At) == selected), scope.People);
    }

    private DateTime SelectedMonth(string? month)
    {
        if (string.IsNullOrWhiteSpace(month))
        {
            var now = clock.GetUtcNow();
            return new DateTime(now.Year, now.Month, 1, 0, 0, 0, DateTimeKind.Utc);
        }

        return DateTime.TryParseExact(month, MONTH_FORMAT, CultureInfo.InvariantCulture, DateTimeStyles.None, out var parsed)
            ? new DateTime(parsed.Year, parsed.Month, 1, 0, 0, 0, DateTimeKind.Utc)
            : throw new BadRequestException("invalid_month", "month");
    }

    // The last twelve months, ending at the current month (or the chosen one when it is later), oldest first. A month more than eleven
    // back starts the strip instead, so the chosen month is always in it.
    private List<DateTime> Window(DateTime selected)
    {
        var now = clock.GetUtcNow();
        var current = new DateTime(now.Year, now.Month, 1, 0, 0, 0, DateTimeKind.Utc);
        var last = selected > current ? selected : current;
        var first = last.AddMonths(-(MONTHS_SHOWN - 1));
        if (selected < first)
        {
            first = selected;
        }

        return Enumerable.Range(0, MONTHS_SHOWN).Select(i => first.AddMonths(i)).ToList();
    }

    private async Task<(List<UsageCall> Calls, Dictionary<Guid, string> People)> ScopeAsync(DateTime from, DateTime to)
    {
        var start = new DateTimeOffset(from, TimeSpan.Zero);
        var end = new DateTimeOffset(to, TimeSpan.Zero);
        var rows = await db.LlmCalls.AsNoTracking().Where(c => c.At >= start && c.At < end).ToListAsync();

        var recordingIds = rows.Where(c => c.RecordingId != null).Select(c => c.RecordingId!.Value).Distinct().ToList();
        var owners = await db.Recordings.AsNoTracking().Where(r => recordingIds.Contains(r.Id)).ToDictionaryAsync(r => r.Id, r => r.UserId);

        var calls = rows.Select(c => ToCall(c, owners)).ToList();
        if (!caller.IsAdmin)
        {
            var me = currentUser.Id;
            // A test an admin ran on this person's recording is the admin's cost, not theirs.
            calls = calls.Where(c => c.Kind != LlmCallKind.Test && c.RecordingId != null && c.PersonId == me).ToList();
        }

        var personIds = calls.Where(c => c.PersonId != null).Select(c => c.PersonId!.Value).Distinct().ToList();
        var people = await db.Users.AsNoTracking().Where(u => personIds.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.Name);
        return (calls, people);
    }

    private static UsageCall ToCall(LlmCall c, Dictionary<Guid, Guid> owners)
    {
        // A test is whoever ran it, even on someone else's recording.
        var person = c.Kind != LlmCallKind.Test && c.RecordingId is { } recording && owners.TryGetValue(recording, out var owner) ? owner : c.UserId;
        return new UsageCall(c.At, c.RecordingId, person, c.Task, c.Kind, c.ProviderId, c.ProviderName, c.ModelId, c.ModelLabel, c.Where,
            c.InputTokens, c.OutputTokens, c.CostUsd, c.CostSource, c.ByFallback, c.AudioMs);
    }

    private static DateTime MonthOf(DateTimeOffset at) => new(at.UtcDateTime.Year, at.UtcDateTime.Month, 1, 0, 0, 0, DateTimeKind.Utc);

    private static string Key(DateTime month) => month.ToString(MONTH_FORMAT, CultureInfo.InvariantCulture);

    private static string Name(DateTime month) => month.ToString("MMM yyyy", CultureInfo.InvariantCulture);

    private static List<UsageMonthView> Months(List<DateTime> window, DateTime selected, List<UsageCall> calls)
    {
        var costs = window.ToDictionary(m => m, m => calls.Where(c => MonthOf(c.At) == m).ToList());
        var largest = costs.Values.Max(c => Sum(c));
        return window.Select(m => new UsageMonthView(
            Key(m),
            m == selected ? Name(m) : m.ToString("MMM", CultureInfo.InvariantCulture),
            CostLabel(costs[m]),
            largest > 0 ? (int)Math.Round(Sum(costs[m]) / largest * 100m, MidpointRounding.AwayFromZero) : 0,
            m == selected)).ToList();
    }

    private static List<UsageCardView> Cards(List<UsageCall> calls, bool isAdmin)
    {
        var tokens = calls.Sum(c => c.Tokens);
        var local = calls.Where(c => c.Where == ModelWhere.Local).Sum(c => c.Tokens);
        var cloud = calls.Where(c => c.Where == ModelWhere.Cloud).ToList();
        var recordings = calls.Where(c => c.RecordingId != null && c.Kind != LlmCallKind.Test).Select(c => c.RecordingId).Distinct().Count();
        var byFallback = calls.Where(c => c.RecordingId != null && c.ByFallback).Select(c => c.RecordingId).Distinct().Count();
        return
        [
            new UsageCardView(isAdmin ? "Cost on the server's keys" : "Cost on your recordings", cloud.Count == 0 ? NO_COST : CostLabel(cloud), CostNote(cloud)),
            new UsageCardView("Tokens", TokenLabels.Count(tokens), "in and out, all providers"),
            new UsageCardView("Ran locally", tokens == 0 ? "0%" : Math.Round(local * 100m / tokens, MidpointRounding.AwayFromZero).ToString("0", CultureInfo.InvariantCulture) + "%", "of tokens · free"),
            new UsageCardView("Recordings processed", recordings.ToString("N0", CultureInfo.InvariantCulture), $"{byFallback} used a fallback"),
        ];
    }

    // "1 to 5 Dec · OpenRouter reported": the days the cost covers and how it was worked out.
    private static string CostNote(List<UsageCall> cloud)
    {
        if (cloud.Count == 0)
        {
            return "No calls to the cloud this month";
        }

        var first = cloud.Min(c => c.At).UtcDateTime;
        var last = cloud.Max(c => c.At).UtcDateTime;
        var days = DayRange(first, last);
        string how;
        if (cloud.Any(c => c.CostSource == CostSource.Reported))
        {
            how = "OpenRouter reported";
        }
        else
        {
            how = cloud.Any(c => c.CostSource == CostSource.Priced) ? "from model prices" : "no price known";
        }

        return $"{days} · {how}";
    }

    private static string DayRange(DateTime first, DateTime last)
    {
        if (first.Date == last.Date)
        {
            return first.ToString("d MMM", CultureInfo.InvariantCulture);
        }

        return first.Month == last.Month
            ? $"{first.Day} to {last.ToString("d MMM", CultureInfo.InvariantCulture)}"
            : $"{first.ToString("d MMM", CultureInfo.InvariantCulture)} to {last.ToString("d MMM", CultureInfo.InvariantCulture)}";
    }

    // Summary, Clean-up, one row per speech model that transcribed, then Tests and regenerates as a row of their own: a regenerate
    // is not the task's normal run.
    private static List<UsageTaskRowView> ByTask(List<UsageCall> calls)
    {
        var tests = calls.Where(c => c.Kind != LlmCallKind.Run).ToList();
        var runs = calls.Where(c => c.Kind == LlmCallKind.Run).ToList();
        var rows = new List<UsageTaskRowView>
        {
            TaskRow("Summary", runs.Where(c => c.Task is not (LlmTask.Cleanup or LlmTask.Transcription)).ToList(), anyModel: false),
            TaskRow("Clean-up", runs.Where(c => c.Task == LlmTask.Cleanup).ToList(), anyModel: false),
        };
        rows.AddRange(TranscriptionRows(runs.Where(c => c.Task == LlmTask.Transcription)));
        rows.Add(TaskRow("Tests and regenerates", tests, anyModel: true));
        return rows;
    }

    // A model that ran on this server says so, and its cost is not applicable.
    private static List<UsageTaskRowView> TranscriptionRows(IEnumerable<UsageCall> calls)
    {
        var models = calls.GroupBy(c => (c.ProviderId, c.ModelId))
            .Select(g => g.ToList())
            .OrderByDescending(g => g.Sum(c => c.AudioMs ?? 0))
            .ThenBy(g => g[0].ModelLabel, StringComparer.OrdinalIgnoreCase)
            .Select(g => (Calls: g, Latest: g.OrderByDescending(c => c.At).First()))
            .ToList();
        return models.ConvertAll(m =>
        {
            var local = m.Latest.ProviderId == TranscriptionUsage.SERVER_PROVIDER_ID;
            // Two providers can offer a model of one name: the provider tells their rows apart.
            var shared = models.Exists(o => o.Latest.ProviderId != m.Latest.ProviderId && o.Latest.ModelLabel == m.Latest.ModelLabel);
            var cloudDetail = shared ? $"{m.Latest.ModelLabel}, {m.Latest.ProviderName}" : m.Latest.ModelLabel;
            return new UsageTaskRowView(
                "Transcription",
                local ? m.Latest.ModelLabel + ", on this server" : cloudDetail,
                local ? "local" : "cloud",
                NONE,
                local ? NONE : CostLabel(m.Calls),
                Count(m.Calls),
                AudioLabel(m.Calls));
        });
    }

    private static UsageTaskRowView TaskRow(string label, List<UsageCall> calls, bool anyModel)
    {
        var detail = anyModel ? "Any model" : ModelDetail(calls);
        var where = calls.Count > 0 && calls.All(c => c.Where == ModelWhere.Local) ? "local" : "cloud";
        return new UsageTaskRowView(label, detail, where, TokenLabels.Count(calls.Sum(c => c.Tokens)), CostLabel(calls), Count(calls), AudioLabel(calls));
    }

    private static string Count(List<UsageCall> calls) => calls.Count.ToString("N0", CultureInfo.InvariantCulture);

    // "1 h 42 min", "6 h 05 min", "42 min": the audio the calls covered, to the minute, and never "0 min" for
    // audio there was. A dash when no call carries audio.
    private static string AudioLabel(List<UsageCall> calls)
    {
        if (!calls.Any(c => c.AudioMs != null))
        {
            return NONE;
        }

        var audioMs = calls.Sum(c => c.AudioMs ?? 0);
        var minutes = Math.Max(audioMs > 0 ? 1 : 0, (long)Math.Round(audioMs / 60_000m, MidpointRounding.AwayFromZero));
        return minutes < 60
            ? $"{minutes} min"
            : $"{minutes / 60} h {(minutes % 60).ToString("00", CultureInfo.InvariantCulture)} min";
    }

    // The model that did most of the work, and how many others shared it.
    private static string ModelDetail(List<UsageCall> calls)
    {
        if (calls.Count == 0)
        {
            return NONE;
        }

        var models = calls.GroupBy(c => (c.ProviderId, c.ModelId)).OrderByDescending(g => g.Sum(c => c.Tokens)).ToList();
        var top = models[0].OrderByDescending(c => c.At).First().ModelLabel;
        return models.Count == 1 ? top : $"{top} and {models.Count - 1} more";
    }

    private static List<UsagePersonRowView> ByPerson(List<UsageCall> calls, Dictionary<Guid, string> people)
        => calls.Where(c => c.PersonId != null)
            .GroupBy(c => c.PersonId!.Value)
            .Select(g => (Name: people.GetValueOrDefault(g.Key, "Unknown"), Calls: g.ToList()))
            .OrderByDescending(p => Sum(p.Calls))
            .ThenByDescending(p => p.Calls.Sum(c => c.Tokens))
            .ThenBy(p => p.Name, StringComparer.OrdinalIgnoreCase)
            .Select(p => new UsagePersonRowView(
                p.Name,
                p.Calls.Where(c => c.RecordingId != null && c.Kind != LlmCallKind.Test).Select(c => c.RecordingId).Distinct().Count(),
                TokenLabels.Count(p.Calls.Sum(c => c.Tokens)),
                CostLabel(p.Calls),
                Count(p.Calls),
                AudioLabel(p.Calls)))
            .ToList();

    private static decimal Sum(List<UsageCall> calls) => calls.Sum(c => c.CostUsd ?? 0m);

    // "$0.00" with no calls, "free" when every call was free, "unknown" when nothing has a known cost, else the money.
    private static string CostLabel(List<UsageCall> calls)
    {
        if (calls.Count == 0)
        {
            return NO_COST;
        }

        var sum = Sum(calls);
        return sum == 0m && calls.Any(c => !c.CostKnown) ? "unknown" : MoneyLabels.Cost(sum);
    }
}
