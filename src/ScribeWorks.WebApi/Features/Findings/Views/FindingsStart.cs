namespace ScribeWorks.WebApi.Features.Findings.Views;

// What @shiplean/findings is started with. Person is the same id the MCP side sends, so a person and their agent count as one.
public sealed record FindingsStart(string App, Guid Person, string Collector);
