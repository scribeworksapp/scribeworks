using System.ComponentModel.DataAnnotations;
using ScribeWorks.WebApi.Features.Speakers.Contracts;

namespace ScribeWorks.WebApi.Tests.Speakers.Contracts;

/// <summary>Request validation by attribute, checked the way model binding reads a record: the constructor parameters' attributes.</summary>
public class SpeakerRequestValidationTests
{
    [Test]
    public void Move_WhenIndexesIsEmpty_ShouldFail()
    {
        Failures(new MoveSegmentsRequest([], null)).ShouldBe(1);
    }

    [Test]
    public void Move_WhenIndexesHasOne_ShouldPass()
    {
        Failures(new MoveSegmentsRequest([12], null)).ShouldBe(0);
    }

    [Test]
    public void Split_WhenAtCharIsNegative_ShouldFail()
    {
        Failures(new SplitSegmentRequest(-1, null)).ShouldBe(1);
    }

    [Test]
    public void Split_WhenAtCharIsZeroOrMore_ShouldPass()
    {
        Failures(new SplitSegmentRequest(0, null)).ShouldBe(0);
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
