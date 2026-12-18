using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Vocabulary.Contracts;

// One word in the vocabulary page. Flags: commonWord (a heard-as form is an everyday word), overridesServer, spellingOnly (no heard-as form).
// CleaningCount is the Queued or Running clean-ups whose TriggerTermId is this term.
public sealed record TermRowView(
    Guid Id,
    string WriteAs,
    IReadOnlyList<string> HeardAs,
    string? Note,
    string AppliedLabel,
    string LastAppliedLabel,
    string AddedLabel,
    string AddedByLabel,
    [param: PhoneValues("commonWord", "overridesServer", "spellingOnly")] IReadOnlyList<string> Flags,
    int CleaningCount);
