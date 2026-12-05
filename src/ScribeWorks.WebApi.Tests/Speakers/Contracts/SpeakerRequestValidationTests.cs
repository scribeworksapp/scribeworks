using System.ComponentModel.DataAnnotations;
using ScribeWorks.WebApi.Features.Speakers.Contracts;

namespace ScribeWorks.WebApi.Tests.Speakers.Contracts;

/// <summary>Request validation by attribute, checked the way model binding reads a record: the constructor parameters' attributes.</summary>
public class SpeakerRequestValidationTests
{
    [Test]
    public void Rename_WhenNameIsOver100Chars_ShouldFail()
    {
        Failures(new RenameSpeakerRequest(new string('a', 101))).ShouldBe(1);
    }

    [Test]
    public void Rename_WhenNameIsEmpty_ShouldFail()
    {
        Failures(new RenameSpeakerRequest("")).ShouldBe(1);
    }

    [Test]
    public void Rename_WhenNameIs100CharsOrNull_ShouldPass()
    {
        Failures(new RenameSpeakerRequest(new string('a', 100))).ShouldBe(0);
        Failures(new RenameSpeakerRequest(null)).ShouldBe(0);
    }

    [TestCase(0)]
    [TestCase(51)]
    public void Identify_WhenExpectedSpeakersIsOutside1To50_ShouldFail(int expected)
    {
        Failures(new IdentifyRequest(true, expected)).ShouldBe(1);
    }

    [TestCase(1)]
    [TestCase(50)]
    public void Identify_WhenExpectedSpeakersIsInside1To50_ShouldPass(int expected)
    {
        Failures(new IdentifyRequest(true, expected)).ShouldBe(0);
    }

    [Test]
    public void Identify_WhenExpectedSpeakersIsNull_ShouldPass()
    {
        Failures(new IdentifyRequest(false, null)).ShouldBe(0);
    }

    private static int Failures<T>(T request)
        where T : class
    {
        var failures = 0;
        var constructor = typeof(T).GetConstructors().Single();
        foreach (var parameter in constructor.GetParameters())
        {
            var value = typeof(T).GetProperty(parameter.Name!)!.GetValue(request);
            var attributes = parameter.GetCustomAttributes(typeof(ValidationAttribute), inherit: true).Cast<ValidationAttribute>();
            var context = new ValidationContext(request) { MemberName = parameter.Name };
            failures += attributes.Count(a => a.GetValidationResult(value, context) != ValidationResult.Success);
        }

        return failures;
    }
}
