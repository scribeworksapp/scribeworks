using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.SummaryTemplates.Contracts;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.SummaryTemplates;

[Route("api/summary-templates")]
public class SummaryTemplatesController(ISummaryTemplateService templates, ISummaryTryService tryService) : ApiControllerBase
{
    [HttpGet]
    [ProducesResponseType<TemplatesPageView>(StatusCodes.Status200OK)]
    public Task<TemplatesPageView> List() => templates.ListAsync();

    [HttpGet("new")]
    [ProducesResponseType<TemplateEditorView>(StatusCodes.Status200OK)]
    public Task<TemplateEditorView> New() => templates.NewAsync();

    [HttpGet("{id:guid}")]
    [ProducesResponseType<TemplateEditorView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<TemplateEditorView> Get(Guid id) => templates.GetAsync(id);

    [HttpPost]
    [ProducesResponseType<TemplateEditorView>(StatusCodes.Status201Created)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    public async Task<CreatedAtActionResult> Create(SaveTemplateRequest request)
    {
        var view = await templates.CreateAsync(request);
        return CreatedAtAction(nameof(Get), new { id = view.Id }, view);
    }

    [HttpPut("{id:guid}")]
    [ProducesResponseType<TemplateEditorView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<TemplateEditorView> Update(Guid id, SaveTemplateRequest request) => templates.UpdateAsync(id, request);

    [HttpDelete("{id:guid}")]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<NoContentResult> Delete(Guid id) => NoContentAfter(templates.DeleteAsync(id));

    [HttpPost("{id:guid}/reset")]
    [ProducesResponseType<TemplateEditorView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<TemplateEditorView> Reset(Guid id) => templates.ResetAsync(id);

    [HttpPost("{id:guid}/duplicate")]
    [ProducesResponseType<TemplateEditorView>(StatusCodes.Status201Created)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public async Task<CreatedAtActionResult> Duplicate(Guid id)
    {
        var view = await templates.DuplicateAsync(id);
        return CreatedAtAction(nameof(Get), new { id = view.Id }, view);
    }

    [HttpPost("try")]
    [ProducesResponseType<TryTemplateResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<TryTemplateResponse> Try(TryTemplateRequest request) => tryService.TryAsync(request);
}
