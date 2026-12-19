namespace ScribeWorks.WebApi.Tests.Transcription.Fakes;

// The one place a test waits for something that must happen: it fails after a bound instead of hanging the run.
public static class Within
{
    private static readonly TimeSpan BOUND = TimeSpan.FromSeconds(5);

    public static async Task<T> SecondsAsync<T>(Task<T> task)
    {
        await SecondsAsync((Task)task);
        return await task;
    }

    public static async Task SecondsAsync(Task task)
    {
        var first = await Task.WhenAny(task, Task.Delay(BOUND));
        first.ShouldBeSameAs(task, "it did not happen in time");
        await task;
    }
}
