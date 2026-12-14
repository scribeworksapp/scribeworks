using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Corrections.Data;

namespace ScribeWorks.WebApi.Features.Corrections;

// What a change to a line is: a heard word put right, a clean-up change, formatting or a rewrite.
public interface ICorrectionKinds
{
    CorrectionKind Classify(string rawBefore, string? cleanBefore, string after);

    // True when the change swaps one word for another, so the person can be offered a vocabulary rule for it.
    bool IsWordSwap(CorrectionKind kind);
}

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
