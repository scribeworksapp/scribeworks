using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Recordings.Sharing.Contracts;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Recordings.Sharing;

// The owner's sharing routes for one recording (C5). Approved people only (the default policy); a non-owner gets 404.
[Route("api/recordings/{id:guid}/sharing")]
public class SharingController(ISharingService sharing) : ApiControllerBase
{
    [HttpGet]
    [ProducesResponseType<SharingView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<SharingView> Get(Guid id) => sharing.GetAsync(id, BaseUrl);

    [HttpPost("people")]
    [ProducesResponseType<SharingView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<SharingView> AddPeople(Guid id, AddSharePeopleRequest request) => sharing.AddPeopleAsync(id, request.UserIds, BaseUrl);

    [HttpDelete("people/{userId:guid}")]
    [ProducesResponseType<SharingView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<SharingView> RemovePerson(Guid id, Guid userId) => sharing.RemovePersonAsync(id, userId, BaseUrl);

    [HttpPut("link")]
    [ProducesResponseType<SharingView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<SharingView> SetLink(Guid id, SetLinkScopeRequest request) => sharing.SetLinkScopeAsync(id, request.Scope, BaseUrl);

    [HttpDelete]
    [ProducesResponseType<SharingView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<SharingView> Stop(Guid id) => sharing.StopAsync(id, BaseUrl);

    private string BaseUrl => $"{Request.Scheme}://{Request.Host}";
}
