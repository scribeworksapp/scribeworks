using System.ComponentModel.DataAnnotations;

namespace ScribeWorks.AppCompat.Tests.Spec.Samples;

public record LimitedRequest(
    [param: Required, AllowedValues("mic", "file", "plaud")] string SourceKind,
    [param: Required, StringLength(200, MinimumLength = 1)] string SourceName,
    [param: Required, MaxLength(20_000)] IReadOnlyList<string> Segments);
