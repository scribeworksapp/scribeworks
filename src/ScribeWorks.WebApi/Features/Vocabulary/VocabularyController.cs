using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Vocabulary.Contracts;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Vocabulary;

[Route("api/vocabulary")]
public class VocabularyController(IVocabularyService vocabulary, VocabularyGuards guards) : ApiControllerBase
{
    [HttpGet]
    [ProducesResponseType<VocabularyPageView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    public Task<VocabularyPageView> Get(string? list, string? q, int skip) => vocabulary.GetPageAsync(VocabularyGuards.CheckList(list ?? "mine"), q, skip);

    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpPost]
    [ProducesResponseType<AddTermResult>(StatusCodes.Status201Created)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public async Task<ObjectResult> Post(AddTermRequest request)
    {
        await guards.CheckAddAsync(request);
        return StatusCode(StatusCodes.Status201Created, await vocabulary.AddAsync(request));
    }

    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpPut("{id:guid}")]
    [ProducesResponseType<TermRowView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public async Task<TermRowView> Put(Guid id, UpdateTermRequest request)
    {
        await guards.CheckChangeAsync(id, request);
        return await vocabulary.UpdateAsync(id, request);
    }

    [HttpDelete("{id:guid}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public async Task<NoContentResult> Delete(Guid id)
    {
        await guards.CheckDeleteAsync(id);
        return await NoContentAfter(vocabulary.DeleteAsync(id));
    }

    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpGet("affected")]
    [ProducesResponseType<AffectedView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    public Task<AffectedView> GetAffected([FromQuery] string[]? heard, Guid? exclude) => vocabulary.AffectedAsync(VocabularyGuards.CheckHeard(heard), exclude);

    [HttpPost("reclean")]
    [ProducesResponseType<RecleanResult>(StatusCodes.Status202Accepted)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public async Task<AcceptedResult> Reclean(RecleanRequest request) => Accepted(await vocabulary.RecleanAsync(await guards.CheckRecleanAsync(request)));

    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpGet("phone")]
    [ProducesResponseType<PhoneVocabularyView>(StatusCodes.Status200OK)]
    public Task<PhoneVocabularyView> GetPhone() => vocabulary.PhoneAsync();
}
