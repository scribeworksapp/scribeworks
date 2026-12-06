#pragma warning disable AG0003 // the contract takes the whole HttpContext: the request and its Items are both read
namespace ScribeWorks.WebApi.Infrastructure.Identity.Proxy;

// Why proxy sign-in refused this request, kept on the request for the auth options answer (C7). P1 sets it.
public static class ProxyRefusal
{
    public enum Reason
    {
        NoIdentity,
        AccountDisabled,
    }

    private const string ITEMS_KEY = "ScribeWorks.ProxyRefusal";

    public static void Set(HttpContext context, Reason reason) => context.Items[ITEMS_KEY] = reason;

    public static Reason? Get(HttpContext context) => context.Items.TryGetValue(ITEMS_KEY, out var value) && value is Reason reason ? reason : null;
}
