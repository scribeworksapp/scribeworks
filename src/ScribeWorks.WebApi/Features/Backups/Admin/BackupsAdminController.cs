using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Backups.Contracts;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity.Gate;

namespace ScribeWorks.WebApi.Features.Backups.Admin;

// Settings › Backups (K7).
[Route("api/admin/backups")]
[Authorize(Policy = AdminPolicy.NAME)]
public class BackupsAdminController(IBackupsAdmin backups) : ApiControllerBase
{
    [HttpGet]
    [ProducesResponseType<BackupsPageView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<BackupsPageView> Get(CancellationToken cancellationToken) => backups.PageAsync(cancellationToken);

    [HttpPut("settings")]
    [ProducesResponseType<BackupsPageView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<BackupsPageView> Save(BackupSettingsRequest request, CancellationToken cancellationToken) =>
        backups.SaveAsync(request, cancellationToken);

    [HttpPost("test")]
    [ProducesResponseType<BackupTestView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<BackupTestView> Test(BackupTestRequest request, CancellationToken cancellationToken) =>
        backups.TestAsync(request, cancellationToken);

    [HttpPost("run")]
    [ProducesResponseType<BackupsPageView>(StatusCodes.Status202Accepted)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public async Task<ObjectResult> Run(CancellationToken cancellationToken) =>
        StatusCode(StatusCodes.Status202Accepted, await backups.RunNowAsync(cancellationToken));

    [HttpGet("schedule-preview")]
    [ProducesResponseType<BackupScheduleView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<BackupScheduleView> SchedulePreview([FromQuery] string? cron, CancellationToken cancellationToken) =>
        backups.PreviewScheduleAsync(cron, cancellationToken);
}
