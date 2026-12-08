using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Ai.Contracts;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Ai.Usage;

[Route("api/settings")]
public class UsageController(IUsageReport usage) : ApiControllerBase
{
    [HttpGet("usage")]
    [ProducesResponseType<UsageView>(StatusCodes.Status200OK)]
    public Task<UsageView> Get(string? month) => usage.GetAsync(month);

    [HttpGet("usage.csv")]
    [Produces("text/csv")]
    [ProducesResponseType<string>(StatusCodes.Status200OK)]
    public async Task<ContentResult> GetCsv(string? month) => Content(await usage.CsvAsync(month), "text/csv");
}
