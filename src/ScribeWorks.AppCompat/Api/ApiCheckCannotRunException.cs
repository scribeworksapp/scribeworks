namespace ScribeWorks.AppCompat.Api;

// The api check couldn't compare (a missing tool, a git error, an unreadable file). It returns 2 with this message, never 0.
public sealed class ApiCheckCannotRunException : Exception
{
    public ApiCheckCannotRunException(string message, Exception? inner = null)
        : base(message, inner)
    {
    }
}
