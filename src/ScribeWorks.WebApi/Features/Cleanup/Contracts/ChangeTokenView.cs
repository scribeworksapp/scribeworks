namespace ScribeWorks.WebApi.Features.Cleanup.Contracts;

/// <summary>One word of a Changes view. Kind is same, removed, added or vocab; HeardAs is set only for vocab.</summary>
public record ChangeTokenView(string Text, string Kind, string? HeardAs);
