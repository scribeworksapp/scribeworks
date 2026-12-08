using ScribeWorks.WebApi.Features.Ai.Contracts;

namespace ScribeWorks.WebApi.Features.Ai.Usage;

// Tokens and cost (L6). An admin sees the whole server and a member only their own recordings.
public interface IUsageReport
{
    Task<UsageView> GetAsync(string? month);

    // One row per call, as CSV with the UsageCsv.HEADER columns.
    Task<string> CsvAsync(string? month);
}
