using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace ScribeWorks.WebApi.Data;

// The nullable form of UtcTicksConverter.
public sealed class NullableUtcTicksConverter() : ValueConverter<DateTimeOffset?, long?>(
    value => value == null ? null : value.Value.UtcTicks,
    ticks => ticks == null ? null : new DateTimeOffset(ticks.Value, TimeSpan.Zero))
{
}
