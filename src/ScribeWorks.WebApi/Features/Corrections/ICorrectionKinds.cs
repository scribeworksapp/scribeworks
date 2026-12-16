using ScribeWorks.WebApi.Features.Corrections.Data;

namespace ScribeWorks.WebApi.Features.Corrections;

// What a change to a line is: a heard word put right, a clean-up change, formatting or a rewrite.
public interface ICorrectionKinds
{
    // Takes whole lines, not the changed spans. view is the line the person edited; an empty afterLine is a cleared line.
    CorrectionKind Classify(CorrectionView view, string rawBeforeLine, string? cleanBeforeLine, string afterLine);

    // True when the change swaps one word for another, so the person can be offered a vocabulary rule for it.
    bool IsWordSwap(CorrectionKind kind);
}
