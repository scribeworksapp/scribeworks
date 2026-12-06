using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.SummarySettings.Contracts;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity.Gate;

namespace ScribeWorks.WebApi.Features.SummarySettings;

[Route("api/settings/summaries")]
public class SummarySettingsController(ISummarySettingsService settings, IBackfillService backfill) : ApiControllerBase
{
    [HttpGet]
    [ProducesResponseType<SummarySettingsView>(StatusCodes.Status200OK)]
    public Task<SummarySettingsView> Get() => settings.GetAsync();

    [HttpPut]
    [Authorize(Policy = AdminPolicy.NAME)]
    [ProducesResponseType<SummarySettingsView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<SummarySettingsView> Put(UpdateSummarySettingsRequest request) => settings.UpdateAsync(request);

    [HttpPut("mine")]
    [ProducesResponseType<SummarySettingsView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    public Task<SummarySettingsView> PutMine(MySummaryDefaultRequest request) => settings.UpdateMineAsync(request);

    [HttpPost("test")]
    [Authorize(Policy = AdminPolicy.NAME)]
    [ProducesResponseType<TestConnectionResult>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<TestConnectionResult> Test(TestConnectionRequest request) => settings.TestAsync(request);

    [HttpPost("backfill")]
    [Authorize(Policy = AdminPolicy.NAME)]
    [ProducesResponseType<BackfillStatusView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<BackfillStatusView> Backfill(BackfillRequest request) => backfill.ApplyAsync(request.Action);
}
