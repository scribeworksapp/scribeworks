using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Recordings.Sharing.Contracts;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Recordings.Sharing;

// The Share dialog's people search (C5, D15): open to any approved person.
[Route("api/people")]
public class PeopleSearchController(IPeopleDirectory people) : ApiControllerBase
{
    [HttpGet]
    [ProducesResponseType<PeopleSearchView>(StatusCodes.Status200OK)]
    public Task<PeopleSearchView> Search(string? q) => people.SearchAsync(q);
}
