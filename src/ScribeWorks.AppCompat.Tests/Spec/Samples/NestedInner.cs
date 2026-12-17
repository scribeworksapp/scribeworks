using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.AppCompat.Tests.Spec.Samples;

public record NestedInner(
    [param: PhoneValues("up", "down")] string Direction,
    string? Note);
