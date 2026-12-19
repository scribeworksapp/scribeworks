using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.VoiceProfiles.Matching;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Matching;

// Prints and voices with a score that is exact, for the matcher's boundaries. A score is the dot product of two prints, as the
// matcher computes it, so a test names each score and the result is the same whatever the rule's numbers are.
public static class SharedShapes
{
    // A margin hit "exactly" is built to within this.
    public const double EXACT = 1e-11;

    // How far under a margin still counts as at it: the matcher allows 1e-9 for floating point.
    public const double JUST_UNDER = 1e-10;

#pragma warning disable AG0018 // a print is a float[] by contract
    // A print that stands for one person's voice: two dimensions of the reference, so a print Like it can be tuned finely.
    public static float[] Print(int index, int dim = FakeVoiceEmbedder.DIM)
    {
        var print = new float[dim];
        print[index] = 0.8f;
        print[index + 1] = 0.6f;
        return print;
    }

    // A voice no print made with Print(n) for another n has anything in common with.
    public static float[] Away(int index, int dim = FakeVoiceEmbedder.DIM)
    {
        var print = new float[dim];
        print[index] = 1f;
        return print;
    }

    // A vector whose score with Print(index) is this, to float precision (for scores that need not be exact).
    public static float[] Scoring(int index, double score, int dim = FakeVoiceEmbedder.DIM)
    {
        var voice = new float[dim];
        voice[index] = (float)(score / 0.8);
        return voice;
    }

    // A voice that scores each given person's print (Print(index)) as given, when the people are in different dimensions.
    public static float[] Blend(params (int Index, double Score)[] scores)
    {
        var voice = new float[FakeVoiceEmbedder.DIM];
        foreach (var (index, score) in scores)
        {
            voice[index] = (float)(score / 0.8);
        }

        return voice;
    }

    // A vector whose score with the reference is the given one, to within EXACT. The first dimension takes the score to the last
    // digit a float holds and the second, a tiny amount, the rest.
    public static float[] Like(float[] reference, double score)
    {
        var first = Array.FindIndex(reference, x => x != 0);
        var second = first + 1;
        var result = new float[reference.Length];
        var amount = (float)(score / reference[first]);
        while ((double)amount * reference[first] > score)
        {
            amount = MathF.BitDecrement(amount);
        }

        result[first] = amount;
        var low = 0f;
        var high = 1e-5f;
        for (var i = 0; i < 80; i++)
        {
            var middle = (low + high) / 2;
            result[second] = middle;
            if (OwnerMatcher.ScoreOf(reference, result)!.Value <= score)
            {
                low = middle;
            }
            else
            {
                high = middle;
            }
        }

        result[second] = low;
        Math.Abs(OwnerMatcher.ScoreOf(reference, result)!.Value - score).ShouldBeLessThan(EXACT);
        return result;
    }
#pragma warning restore AG0018

    public static ClusterVoice Voice(float[] print, int speechMs = 6000) => new(print, speechMs);
}
