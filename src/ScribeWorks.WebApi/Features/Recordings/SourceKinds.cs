using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Recordings;

public static class SourceKinds
{
    public static SourceKind Parse(string value)
        => Enum.TryParse<SourceKind>(value, ignoreCase: true, out var kind) && Enum.IsDefined(kind)
            ? kind
            : throw new BadRequestException($"Unknown source kind '{value}'.");
}
