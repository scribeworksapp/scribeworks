using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Speakers;

// The rules of C5 and C6, pure: the speakers block a phone sends, with the speaker of each line.
public static class PhoneSpeakersRules
{
    public const string INVALID_REQUEST = "invalid_request";
    public const int MAX_COUNT = 50;
    public const int MAX_TURNS = 20_000;

    // 400 invalid_request for: a missing block or engine; a count outside 1..50 or an expected outside 1..50; a speaker outside
    // 1..Count in the turns or the segments; turns out of order, overlapping or empty; a Count the turns don't use; a name for an
    // unknown or repeated number, or one longer than Speaker.NAME_MAX once trimmed; and a segmentSpeakers length other than lineCount.
    public static void Validate(PhoneSpeakersInput? block, IReadOnlyList<int?>? segmentSpeakers, int lineCount)
    {
        if (block is null || string.IsNullOrWhiteSpace(block.Engine) || block.Names is null || block.Turns is null || segmentSpeakers is null)
        {
            throw Invalid();
        }

        if (block.Count is < 1 or > MAX_COUNT || block.Expected is < 1 or > MAX_COUNT || block.Turns.Count > MAX_TURNS || segmentSpeakers.Count != lineCount)
        {
            throw Invalid();
        }

        ValidateTurns(block);
        ValidateNames(block);
        if (segmentSpeakers.Any(s => s is < 1 || s > block.Count))
        {
            throw Invalid();
        }
    }

    private static void ValidateTurns(PhoneSpeakersInput block)
    {
        var used = new HashSet<int>();
        var previousEnd = 0;
        foreach (var turn in block.Turns)
        {
            if (turn is null || turn.StartMs < previousEnd || turn.EndMs <= turn.StartMs || turn.Speaker < 1 || turn.Speaker > block.Count)
            {
                throw Invalid();
            }

            used.Add(turn.Speaker);
            previousEnd = turn.EndMs;
        }

        if (used.Count != block.Count)
        {
            throw Invalid();
        }
    }

    private static void ValidateNames(PhoneSpeakersInput block)
    {
        var named = new HashSet<int>();
        foreach (var name in block.Names)
        {
            if (name is null || name.Number < 1 || name.Number > block.Count || string.IsNullOrWhiteSpace(name.Name) || name.Name.Trim().Length > Speaker.NAME_MAX || !named.Add(name.Number))
            {
                throw Invalid();
            }
        }
    }

    private static BadRequestException Invalid() => new(INVALID_REQUEST);
}
