#pragma warning disable AG0003 // the contract takes the whole HttpContext: the request and its Items are both read
namespace ScribeWorks.WebApi.Infrastructure.Identity;

// The phone's own path. /api/app/{rest} serves what /api/{rest} serves, and /api/app/hubs/{rest} serves /hubs/{rest}; the
// middleware rewrites the path before routing and marks the request, and from then on only the phone's key counts.
public static class AppPath
{
    public const string PREFIX = "/api/app";

    public const string HUBS_PREFIX = "/api/app/hubs";

    private const string ITEMS_KEY = "ScribeWorks.AppRequest";

    public static bool IsAppRequest(HttpContext context) => context.Items.ContainsKey(ITEMS_KEY);

    public static void Mark(HttpContext context) => context.Items[ITEMS_KEY] = true;
}
