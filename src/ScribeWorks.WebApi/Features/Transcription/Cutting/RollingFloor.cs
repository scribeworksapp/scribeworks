namespace ScribeWorks.WebApi.Features.Transcription.Cutting;

// The level of the room now: a low percentile of the last ROLL_FRAMES frame levels, kept in order. Port of createRollingFloor in the
// phone's phraseSegmenter.ts.
internal sealed class RollingFloor
{
    private const int ROLL_FRAMES = 500; // 10 s of frame levels
    private const double ROLL_SHARE = 0.1; // the 10th percentile
    private const double ROLL_MIN = 1.0 / 32768; // one 16-bit step, for digital silence

    private readonly Queue<double> _recent = new();
    private readonly List<double> _ordered = [];

    public double Add(double level)
    {
        _recent.Enqueue(level);
        _ordered.Insert(IndexOf(level), level);
        if (_recent.Count > ROLL_FRAMES)
        {
            _ordered.RemoveAt(IndexOf(_recent.Dequeue()));
        }
        return Math.Max(_ordered[(int)Math.Floor(_ordered.Count * ROLL_SHARE)], ROLL_MIN);
    }

    // The first index whose value is not under `value`.
    private int IndexOf(double value)
    {
        var low = 0;
        var high = _ordered.Count;
        while (low < high)
        {
            var mid = (low + high) >> 1;
            if (_ordered[mid] < value)
            {
                low = mid + 1;
            }
            else
            {
                high = mid;
            }
        }
        return low;
    }
}
