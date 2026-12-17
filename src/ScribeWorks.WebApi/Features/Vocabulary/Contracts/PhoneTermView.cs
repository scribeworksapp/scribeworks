using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Vocabulary.Contracts;

// Note is the term's note (the phone sends it back on edit). List is "mine" or "server"; Locked is true for a server term (the phone can't edit it).
public sealed record PhoneTermView(Guid Id, string WriteAs, IReadOnlyList<string> HeardAs, string? Note, [param: PhoneValues("mine", "server")] string List, bool Locked, bool OverridesServer, string AppliedLabel, bool IsNew);
