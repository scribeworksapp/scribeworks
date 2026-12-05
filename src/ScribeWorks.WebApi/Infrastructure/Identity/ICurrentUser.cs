using System.Security.Claims;
using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Infrastructure.Identity;

// Who is making this request: the id in the principal's sub claim, or null when signed out.
public interface ICurrentUser
{
    Guid? Id { get; }
}

// AG0009 asks for fields rather than the whole accessor, but the accessor is how a service reaches the request's principal.
#pragma warning disable AG0009
[RegisterPerRequest(For = typeof(ICurrentUser))]
public sealed class CurrentUser(IHttpContextAccessor http) : ICurrentUser
{
    public Guid? Id => Guid.TryParse(http.HttpContext?.User.FindFirstValue(ScribeWorksClaims.USER_ID), out var id) ? id : null;
}
