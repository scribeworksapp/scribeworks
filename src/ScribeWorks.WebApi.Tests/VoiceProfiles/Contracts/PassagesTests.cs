using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.VoiceProfiles;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Contracts;

public class PassagesTests
{
    [Test]
    public void All_ShouldBeThree_WithTheMockUpsFirst()
    {
        Passages.All.Count.ShouldBe(3);
        Passages.All[0].ShouldBe(
            "The train to the coast leaves at twenty past nine. If it's sunny, we'll walk along the cliffs to the lighthouse and have lunch at the café by the harbour.");
        Passages.All.ShouldAllBe(p => !p.Any(char.IsDigit));
        Passages.All.ShouldAllBe(p => p.Split(' ').Length >= 25 && p.Split(' ').Length <= 40);
    }

    [TestCase("off")]
    [TestCase("none")]
    [TestCase("ready")]
    [TestCase("needs-remake")]
    [TestCase("needs-consent")]
    public void PageGoldens_ShouldHoldThePassages(string state)
    {
        var passages = Golden.Load($"voice-profiles/voice-profile-page-{state}.json")["passages"]!.AsArray();

        passages.Select(p => p!.GetValue<string>()).ShouldBe(Passages.All);
    }
}
