using ScribeWorks.AppCompat.Checks;

namespace ScribeWorks.AppCompat.Spec;

// spec writes the phone's OpenAPI document (K2); spec --check fails when the committed one differs from the code.
public sealed class SpecCheck(IPhoneSpec spec, TextWriter output) : ICheck
{
    public const string PATH = "src/contracts/openapi-phone.json";

    public const string COMMAND = "dotnet run --project src/ScribeWorks.AppCompat -- spec";

    public string Verb => "spec";

    public async Task<CheckResult> RunAsync(CheckOptions options, CancellationToken ct)
    {
        var path = Path.Combine(options.RepositoryRoot, PATH);
        var generated = await spec.GenerateAsync(ct);
        if (!options.CheckOnly)
        {
            await File.WriteAllTextAsync(path, generated, ct);
            await output.WriteLineAsync($"spec: wrote {PATH}");
            return CheckResult.Passed;
        }

        var committed = File.Exists(path) ? await File.ReadAllTextAsync(path, ct) : null;
        if (committed == generated)
        {
            await output.WriteLineAsync($"spec: {PATH} is up to date");
            return CheckResult.Passed;
        }

        await output.WriteLineAsync($"spec: {PATH} is out of date. Run `{COMMAND}` and commit the result.");
        return CheckResult.Failed;
    }
}
