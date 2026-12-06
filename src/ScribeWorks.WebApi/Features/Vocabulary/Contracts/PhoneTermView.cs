namespace ScribeWorks.WebApi.Features.Vocabulary.Contracts;

// List is "mine" or "server"; Locked is true for a server term (the phone can't edit it).
public sealed record PhoneTermView(Guid Id, string WriteAs, IReadOnlyList<string> HeardAs, string List, bool Locked, bool OverridesServer, string AppliedLabel, bool IsNew);
