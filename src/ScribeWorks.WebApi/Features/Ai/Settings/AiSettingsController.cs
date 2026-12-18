using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Ai.Contracts;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity.Gate;

namespace ScribeWorks.WebApi.Features.Ai.Settings;

[Route("api/settings/ai")]
public class AiSettingsController(IAiSettingsService settings) : ApiControllerBase
{
    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpGet]
    [ProducesResponseType<AiSettingsView>(StatusCodes.Status200OK)]
    public Task<AiSettingsView> Get() => settings.GetAsync();

    [HttpPut("tasks/{task}")]
    [Authorize(Policy = AdminPolicy.NAME)]
    [ProducesResponseType<AiSettingsView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<AiSettingsView> PutTask(string task, TaskModelRequest request) => settings.SetTaskAsync(task, request);

    [HttpPut("privacy")]
    [Authorize(Policy = AdminPolicy.NAME)]
    [ProducesResponseType<AiSettingsView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<AiSettingsView> PutPrivacy(PrivacyRequest request) => settings.SetPrivacyAsync(request);
}
