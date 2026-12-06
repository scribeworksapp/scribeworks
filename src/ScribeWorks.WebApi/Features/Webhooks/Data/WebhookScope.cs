namespace ScribeWorks.WebApi.Features.Webhooks.Data;

// Whose webhook it is: one person's, or the whole server's (admins only).
public enum WebhookScope
{
    User,
    Server,
}
