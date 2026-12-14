using ScribeWorks.WebApi.Features.Corrections.Data;

namespace ScribeWorks.WebApi.Features.Corrections;

// What a change to a line is: a heard word put right, a clean-up change, formatting or a rewrite.
public interface ICorrectionKinds
{
    CorrectionKind Classify(string rawBefore, string? cleanBefore, string after);

    // True when the change swaps one word for another, so the person can be offered a vocabulary rule for it.
    bool IsWordSwap(CorrectionKind kind);
}
