namespace ScribeWorks.AppCompat.Journeys;

public static class HealthWait
{
    // Polls /health until it answers, `failed` says the server is gone, or the time is up. Returns an error text, or null when healthy.
    public static async Task<string?> UntilHealthyAsync(Uri server, TimeSpan limit, TimeProvider clock, Func<string?> failed, CancellationToken ct)
    {
        using var http = new HttpClient { BaseAddress = server, Timeout = TimeSpan.FromSeconds(5) };
        using var timeout = new CancellationTokenSource(limit, clock);
        using var either = CancellationTokenSource.CreateLinkedTokenSource(ct, timeout.Token);
        try
        {
            while (true)
            {
                if (failed() is { } reason)
                {
                    return reason;
                }

                try
                {
                    using var response = await http.GetAsync("/health", either.Token);
                    if (response.IsSuccessStatusCode)
                    {
                        return null;
                    }
                }
                catch (HttpRequestException)
                {
                    // not listening yet
                }
                catch (TaskCanceledException) when (!either.IsCancellationRequested)
                {
                    // one slow answer
                }

                await Task.Delay(TimeSpan.FromMilliseconds(250), clock, either.Token);
            }
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            return $"{server} did not answer /health within {limit.TotalSeconds:0} seconds.";
        }
    }
}
