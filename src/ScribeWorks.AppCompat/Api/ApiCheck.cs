using ScribeWorks.AppCompat.Checks;

namespace ScribeWorks.AppCompat.Api;

public sealed class ApiCheck(TextWriter output) : ICheck
{
    public string Verb => "api";

    public async Task<CheckResult> RunAsync(CheckOptions options, CancellationToken ct)
    {
#pragma warning disable S1135 // the placeholder the next task replaces
        // TODO: compare with the supported releases
#pragma warning restore S1135
        await output.WriteLineAsync("api: not built yet");
        return CheckResult.Passed;
    }
}
