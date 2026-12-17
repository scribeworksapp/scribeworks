using ScribeWorks.AppCompat.Checks;
using ScribeWorks.AppCompat.Spec;

namespace ScribeWorks.AppCompat.Tests.Checks;

public class SpecCheckTests
{
    private readonly StringWriter _output = new();
    private string _root = "";

    [SetUp]
    public void MakeRepository()
    {
        _root = Path.Combine(Path.GetTempPath(), "appcompat-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(Path.Combine(_root, "src", "contracts"));
    }

    [TearDown]
    public void RemoveRepository() => Directory.Delete(_root, recursive: true);

    [Test]
    public async Task Check_WhenCommittedDocumentDiffers_ShouldReturn1AndNameTheCommand()
    {
        await File.WriteAllTextAsync(Path.Combine(_root, SpecCheck.PATH), "old\n");

        var result = await new SpecCheck(new StubSpec("new\n"), _output).RunAsync(new CheckOptions(_root, CheckOnly: true), CancellationToken.None);

        result.ShouldBe(CheckResult.Failed);
        _output.ToString().ShouldContain("dotnet run --project src/ScribeWorks.AppCompat -- spec");
        (await File.ReadAllTextAsync(Path.Combine(_root, SpecCheck.PATH))).ShouldBe("old\n");
    }

    [Test]
    public async Task Check_WhenCommittedDocumentMatches_ShouldPass()
    {
        await File.WriteAllTextAsync(Path.Combine(_root, SpecCheck.PATH), "same\n");

        var result = await new SpecCheck(new StubSpec("same\n"), _output).RunAsync(new CheckOptions(_root, CheckOnly: true), CancellationToken.None);

        result.ShouldBe(CheckResult.Passed);
    }

    [Test]
    public async Task Spec_WhenNotChecking_ShouldWriteTheDocument()
    {
        var result = await new SpecCheck(new StubSpec("fresh\n"), _output).RunAsync(new CheckOptions(_root), CancellationToken.None);

        result.ShouldBe(CheckResult.Passed);
        (await File.ReadAllTextAsync(Path.Combine(_root, SpecCheck.PATH))).ShouldBe("fresh\n");
    }

    private sealed class StubSpec(string document) : IPhoneSpec
    {
        public Task<string> GenerateAsync(CancellationToken ct) => Task.FromResult(document);
    }
}
