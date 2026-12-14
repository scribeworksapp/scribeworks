using ScribeWorks.AppCompat.Checks;

namespace ScribeWorks.AppCompat.Journeys;

public sealed class JourneysCheck(TextWriter output) : ICheck
{
    public string Verb => "journeys";

    public async Task<CheckResult> RunAsync(CheckOptions options, CancellationToken ct)
    {
#pragma warning disable S1135 // the placeholder the next task replaces
        // TODO: run the released journeys
#pragma warning restore S1135
        await output.WriteLineAsync("journeys: not built yet");
        return CheckResult.Passed;
    }
}
