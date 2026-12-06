namespace ScribeWorks.WebApi.Features.SummarySettings.Contracts;

// The reply to test (S18, S19): ok or not, a plain-words message and detail, the models the endpoint lists, the time taken and a parts estimate such as "a 1-hour transcript is summarised in about 4 parts". A failed test is a 200 with ok false.
public sealed record TestConnectionResult(bool Ok, string Message, string? Detail, IReadOnlyList<string> Models, double? Seconds, string? PartsEstimate);
