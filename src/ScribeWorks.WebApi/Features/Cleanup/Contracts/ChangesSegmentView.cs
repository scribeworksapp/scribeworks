namespace ScribeWorks.WebApi.Features.Cleanup.Contracts;

public record ChangesSegmentView(int Index, string TimeLabel, IReadOnlyList<ChangeTokenView> Tokens);
