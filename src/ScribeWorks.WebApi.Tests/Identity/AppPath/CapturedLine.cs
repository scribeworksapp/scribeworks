using Microsoft.Extensions.Logging;

namespace ScribeWorks.WebApi.Tests.Identity.PhonePath;

public sealed record CapturedLine(string Category, LogLevel Level, string Message, IReadOnlyDictionary<string, string> Scope);
