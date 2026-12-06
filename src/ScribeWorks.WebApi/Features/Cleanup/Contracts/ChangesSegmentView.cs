namespace ScribeWorks.WebApi.Features.Cleanup.Contracts;

public record ChangesSegmentView(int Index, long StartMs, string TimeLabel, IReadOnlyList<ChangeTokenView> Tokens);
