using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.AppCompat.Tests.Spec.Samples;

public record MarkedRequest(string Name, [param: PhoneRequired] string? Sha, string? Note);
