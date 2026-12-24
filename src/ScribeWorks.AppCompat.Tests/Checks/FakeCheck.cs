using ScribeWorks.AppCompat.Checks;

namespace ScribeWorks.AppCompat.Tests.Checks;

public sealed class FakeCheck(string verb, CheckResult result) : ICheck
{
    public string Verb => verb;

    private readonly List<CheckOptions> _runs = [];

    public IReadOnlyList<CheckOptions> Runs => _runs;

    public Task<CheckResult> RunAsync(CheckOptions options, CancellationToken ct)
    {
        _runs.Add(options);
        return Task.FromResult(result);
    }
}
