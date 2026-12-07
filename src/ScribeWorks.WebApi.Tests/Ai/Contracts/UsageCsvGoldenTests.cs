using ScribeWorks.WebApi.Features.Ai.Contracts;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Ai.Contracts;

[TestFixture]
public class UsageCsvGoldenTests
{
    [Test]
    public void Header_ShouldMatchTheGolden()
    {
        var lines = Golden.LoadText("ai/usage.csv").Split('\n', StringSplitOptions.RemoveEmptyEntries);

        lines[0].TrimEnd('\r').ShouldBe(UsageCsv.HEADER);
        lines.Skip(1).ShouldAllBe(row => row.Split(',').Length == UsageCsv.HEADER.Split(',').Length);
    }
}
