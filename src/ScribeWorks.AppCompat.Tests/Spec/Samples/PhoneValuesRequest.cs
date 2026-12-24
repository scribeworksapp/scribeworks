using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.AppCompat.Tests.Spec.Samples;

public record PhoneValuesReply(
    [param: PhoneValues("idle", "running", "failed")] string State,
    [param: PhoneValues("on", "off")] string? Switch);
