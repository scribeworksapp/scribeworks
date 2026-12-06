using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Webhooks.Contracts;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Webhooks;

// Webhook settings (H3): the caller's list, the form, and create, update and delete.
[Route("api/webhooks")]
public class WebhooksController(IWebhookLists lists, IWebhookEditor editor) : ApiControllerBase
{
    [HttpGet]
    [ProducesResponseType<WebhooksPageView>(StatusCodes.Status200OK)]
    public Task<WebhooksPageView> List() => lists.MineAsync();

    [HttpGet("new")]
    [ProducesResponseType<WebhookEditView>(StatusCodes.Status200OK)]
    public Task<WebhookEditView> New(string? scope) => editor.BlankAsync(scope);

    [HttpGet("{id}")]
    [ProducesResponseType<WebhookEditView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<WebhookEditView> Get(string id) => editor.GetAsync(id);

    [HttpPost]
    [ProducesResponseType<WebhookSecretView>(StatusCodes.Status201Created)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public async Task<ObjectResult> Create(WebhookInputRequest input)
        => StatusCode(StatusCodes.Status201Created, await editor.CreateAsync(input));

    [HttpPatch("{id}")]
    [ProducesResponseType<WebhookEditView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<WebhookEditView> Update(string id, WebhookInputRequest input) => editor.UpdateAsync(id, input);

    [HttpDelete("{id}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<NoContentResult> Delete(string id) => NoContentAfter(editor.DeleteAsync(id));
}
