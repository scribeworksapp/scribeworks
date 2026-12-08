using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Ai.Contracts;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity.Gate;

namespace ScribeWorks.WebApi.Features.Ai.Catalog;

[Route("api/settings/ai")]
[Authorize(Policy = AdminPolicy.NAME)]
public class ModelsController(IModelCatalog catalog, IModelTester tester) : ApiControllerBase
{
    [HttpGet("models")]
    [ProducesResponseType<PickerView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<PickerView> Get([FromQuery] PickerQuery query) => catalog.ListAsync(query);

    [HttpGet("samples")]
    [ProducesResponseType<IReadOnlyList<SampleRecordingView>>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<IReadOnlyList<SampleRecordingView>> GetSamples() => tester.SamplesAsync();

    [HttpPost("models/test")]
    [ProducesResponseType<ModelTestView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<ModelTestView> Test(ModelTestRequest request) => tester.TestAsync(request);
}
