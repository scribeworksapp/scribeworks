namespace ScribeWorks.AppCompat.Checks;

public interface ICheck
{
    string Verb { get; }

    Task<CheckResult> RunAsync(CheckOptions options, CancellationToken ct);
}
