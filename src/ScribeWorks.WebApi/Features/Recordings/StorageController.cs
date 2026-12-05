using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity.Gate;

namespace ScribeWorks.WebApi.Features.Recordings;

[Route("api/storage")]
[Authorize(Policy = AdminPolicy.NAME)]
public class StorageController(IStorageSummary storage) : ApiControllerBase
{
    [HttpGet]
    [ProducesResponseType<StorageView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<StorageView> Get() => storage.GetAsync();
}
