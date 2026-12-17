namespace ScribeWorks.AppCompat.Journeys;

// A server that is already running; nothing to stop.
public sealed class GivenServer(Uri address, string email, string password) : JourneyServer(address.ToString(), address, email, password)
{
    protected override ValueTask StopAsync() => ValueTask.CompletedTask;
}
