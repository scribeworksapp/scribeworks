namespace ScribeWorks.AppCompat.Tests.Journeys;

// Notes how long each wait was meant to be and ends it at once.
public sealed class SkippingClock(Action onWait) : TimeProvider
{
    private readonly List<TimeSpan> _waits = [];

    public IReadOnlyList<TimeSpan> Waits => _waits;

    public override ITimer CreateTimer(TimerCallback callback, object? state, TimeSpan dueTime, TimeSpan period)
    {
        _waits.Add(dueTime);
        onWait();
        return base.CreateTimer(callback, state, TimeSpan.Zero, period);
    }
}
