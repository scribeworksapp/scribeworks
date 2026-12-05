using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Webhooks.Contracts;

namespace ScribeWorks.WebApi.Features.Webhooks;

// Making and changing a webhook: the blank form, read, create, update, delete, a new secret and turning it back on.
public interface IWebhookEditor
{
    Task<WebhookEditView> BlankAsync(string? scope);

    Task<WebhookEditView> GetAsync(string id);

    Task<WebhookSecretView> CreateAsync(WebhookInputRequest input);

    Task<WebhookEditView> UpdateAsync(string id, WebhookInputRequest input);

    Task DeleteAsync(string id);

    Task<WebhookSecretView> RotateAsync(string id, bool keepOld);

    Task TurnOnAsync(string id);
}

[RegisterPerRequest(For = typeof(IWebhookEditor))]
public class WebhookEditor(IWebhookAccess access) : IWebhookEditor
{
    // S1135 flags the markers below as errors; they stay until the editor is built. Each one that takes an id checks
    // access first, so who may reach the webhook is already settled.
#pragma warning disable S1135
    public Task<WebhookEditView> BlankAsync(string? scope) => throw new NotSupportedException(); // TODO: the blank form

    public async Task<WebhookEditView> GetAsync(string id)
    {
        await access.FindAsync(id);
        throw new NotSupportedException(); // TODO: the edit form
    }

    public Task<WebhookSecretView> CreateAsync(WebhookInputRequest input) => throw new NotSupportedException(); // TODO: create a webhook

    public async Task<WebhookEditView> UpdateAsync(string id, WebhookInputRequest input)
    {
        await access.FindAsync(id);
        throw new NotSupportedException(); // TODO: update a webhook
    }

    public async Task DeleteAsync(string id)
    {
        await access.FindAsync(id);
        throw new NotSupportedException("Deleting a webhook is not built yet."); // TODO: soft delete a webhook
    }

    public async Task<WebhookSecretView> RotateAsync(string id, bool keepOld)
    {
        await access.FindAsync(id);
        throw new NotSupportedException(); // TODO: a new signing secret
    }

    public async Task TurnOnAsync(string id)
    {
        await access.FindAsync(id);
        throw new NotSupportedException("Turning a webhook on is not built yet."); // TODO: turn a webhook back on
    }
#pragma warning restore S1135
}
