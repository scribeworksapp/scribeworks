using System.Text.RegularExpressions;
using ScribeWorks.WebApi.Features.Events;

namespace ScribeWorks.WebApi.Tests.Events;

[TestFixture]
public class EventIdsTests
{
    [Test]
    public void EventIds_WhenMade_ShouldMatchTheFormatAndSortByTime()
    {
        var start = new DateTimeOffset(2026, 12, 5, 10, 41, 7, TimeSpan.Zero);
        DateTimeOffset[] times =
        [
            DateTimeOffset.UnixEpoch,
            start,
            start.AddMilliseconds(1),
            start.AddMilliseconds(2),
            start.AddSeconds(1),
            new DateTimeOffset(2026, 12, 5, 18, 0, 0, TimeSpan.FromHours(7)).AddDays(1),
            start.AddYears(5),
        ];

        var ids = times.Select(EventIds.New).ToList();

        ids.ShouldAllBe(id => Regex.IsMatch(id, "^evt_[0-9A-HJKMNP-TV-Z]{17}$"));
        ids.Order(StringComparer.Ordinal).ShouldBe(ids);
        EventIds.New(start).ShouldNotBe(EventIds.New(start));
    }
}
