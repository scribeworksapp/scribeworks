using ScribeWorks.WebApi.Infrastructure;
using ShipLean.Backups;

namespace ScribeWorks.WebApi.Features.Backups.Admin;

public static class BackupRuleResults
{
    // The value the package's rule accepted, or its first error as a 400 on the field it names.
    public static T Accepted<T>(BackupRuleResult<T> result) => result.Error is { } error
        ? throw new BadRequestException(error.Message, error.Field)
        : result.Value!;
}
