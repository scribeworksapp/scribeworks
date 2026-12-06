namespace ScribeWorks.WebApi.Features.Cleanup.Contracts;

/// <summary>The Clean-up card in the side panel (W6): what the stored clean text came from. Present for ready and partial.</summary>
public record CleanupCardView(string ModeLabel, string CleanedLabel, string ModelLabel, string ChangesLabel, string VocabularyLabel, string KeptRawLabel);
