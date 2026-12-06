using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Recordings.Contracts;

/// <summary>The values of the list's owner parameter (C4). Absent means mine; anything else is 400 bad_owner.</summary>
public static class OwnerFilter
{
    public const string MINE = "mine";
    public const string OTHERS = "others";
    public const string ALL = "all";

    public static string Parse(string? value) => value switch
    {
        null or "" => MINE,
        MINE or OTHERS or ALL => value,
        _ => throw new BadRequestException("bad_owner"),
    };
}
