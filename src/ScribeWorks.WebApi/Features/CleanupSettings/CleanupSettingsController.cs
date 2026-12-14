using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.CleanupSettings.Contracts;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.CleanupSettings;

[Route("api/settings/cleanup")]
public class CleanupSettingsController(ICleanupSettingsService settings) : ApiControllerBase
{
    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpGet]
    [ProducesResponseType<CleanupSettingsView>(StatusCodes.Status200OK)]
    public Task<CleanupSettingsView> Get() => settings.GetAsync();

    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpPut]
    [ProducesResponseType<CleanupSettingsView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    public Task<CleanupSettingsView> Put(UpdateCleanupSettingsRequest request) => settings.UpdateAsync(CleanupSettingsGuards.Check(request));
}
