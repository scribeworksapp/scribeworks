using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Webhooks.Contracts;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Webhooks;

// What a person does with one webhook (H3): a new secret, turn it back on, send a test, try the waiting retries now.
[Route("api/webhooks/{id}")]
public class WebhookActionsController(IWebhookEditor editor, IWebhookTester tester, IRetryNow retryNow) : ApiControllerBase
{
    [HttpPost("secret")]
    [ProducesResponseType<WebhookSecretView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<WebhookSecretView> Secret(string id, RotateSecretRequest request) => editor.RotateAsync(id, request.KeepOld);

    [HttpPost("turn-on")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<NoContentResult> TurnOn(string id) => NoContentAfter(editor.TurnOnAsync(id));

    [HttpPost("test")]
    [ProducesResponseType<TestResultView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<TestResultView> Test(string id, TestEventRequest request, CancellationToken ct) => tester.SendAsync(id, request.Event, ct);

    [HttpPost("retry-now")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<NoContentResult> RetryNow(string id, CancellationToken ct) => NoContentAfter(retryNow.RunAsync(id, ct));
}
