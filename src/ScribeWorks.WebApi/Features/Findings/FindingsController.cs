using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Findings.Views;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Findings;

// How the web app starts counting features for the signed-in person. An approved person.
[Route("api/findings")]
public class FindingsController(IFindingsPage page) : ApiControllerBase
{
    [HttpGet]
    [ProducesResponseType<FindingsView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    public Task<FindingsView> Get() => page.GetAsync();
}
