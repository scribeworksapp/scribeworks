using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Corrections.Data;

namespace ScribeWorks.WebApi.Features.Corrections;

[RegisterPerRequest(For = typeof(ICorrectionKinds))]
public sealed class CorrectionKinds : ICorrectionKinds
{
    public CorrectionKind Classify(string rawBefore, string? cleanBefore, string after)
    {
#pragma warning disable S1135
        // TODO: tell the four kinds apart; until then every change counts as a heard word put right.
#pragma warning restore S1135
        return CorrectionKind.Misheard;
    }

    public bool IsWordSwap(CorrectionKind kind) => kind is CorrectionKind.Misheard or CorrectionKind.Cleanup;
}
