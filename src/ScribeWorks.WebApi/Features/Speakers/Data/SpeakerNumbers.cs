namespace ScribeWorks.WebApi.Features.Speakers.Data;

public static class SpeakerNumbers
{
    // The next number for a recording. Merged and removed speakers still count, so a number is never reused.
    public static int Next(IEnumerable<Speaker> speakers) => speakers.Select(s => s.Number).DefaultIfEmpty(0).Max() + 1;
}
