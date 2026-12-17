namespace ScribeWorks.AppCompat.Journeys;

// A server did not start, or did not let the journey sign in. The check could not run (2).
public class JourneyServerException(string message) : Exception(message)
{
}
