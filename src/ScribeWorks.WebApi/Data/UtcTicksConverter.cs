using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace ScribeWorks.WebApi.Data;

// A DateTimeOffset stored as its UTC ticks. The offset is not kept; a column whose offset matters stores it beside.
public sealed class UtcTicksConverter() : ValueConverter<DateTimeOffset, long>(
    value => value.UtcTicks,
    ticks => new DateTimeOffset(ticks, TimeSpan.Zero))
{
}
