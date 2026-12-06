using ScribeWorks.WebApi.Features.Summaries.Templates;

namespace ScribeWorks.WebApi.Tests.Summaries;

// Unit tests for the built-in templates, which are plain data in code.
[TestFixture]
public class BuiltInTemplatesTests
{
    [Test]
    public void BuiltIns_WhenListed_ShouldHaveSixWithGeneralAsFallback()
    {
        BuiltInTemplates.All.Select(t => t.Key).ShouldBe(
            [BuiltInTemplates.MEETING, BuiltInTemplates.INTERVIEW, BuiltInTemplates.LECTURE, BuiltInTemplates.ONE_ON_ONE, BuiltInTemplates.VOICE_NOTE, BuiltInTemplates.GENERAL]);
        BuiltInTemplates.All.Single(t => !t.InDetect).Key.ShouldBe(BuiltInTemplates.GENERAL);
    }

    [Test]
    public void BuiltIns_WhenListed_ShouldHaveUniqueKeysAndNames()
    {
        BuiltInTemplates.All.Select(t => t.Key).Distinct().Count().ShouldBe(6);
        BuiltInTemplates.All.Select(t => t.Name).Distinct().Count().ShouldBe(6);
    }

    [Test]
    public void BuiltIns_WhenListed_ShouldHaveTwoSectionsAndTextEach()
    {
        foreach (var template in BuiltInTemplates.All)
        {
            template.Sections.Count.ShouldBeGreaterThanOrEqualTo(2, template.Key);
            template.Sections.Select(s => s.Heading).Distinct().Count().ShouldBe(template.Sections.Count, template.Key);
            template.Sections.ShouldAllBe(s => s.Instruction.Length > 0);
            template.WhenToUse.ShouldNotBeNullOrWhiteSpace();
            template.Instructions.ShouldNotBeNullOrWhiteSpace();
            template.ContentVersion.ShouldBeGreaterThanOrEqualTo(1);
        }
    }
}
