namespace ScribeWorks.WebApi.Features.Cleanup.Contracts;

/// <summary>A vocabulary fix in a clean segment: Start and End are character offsets into the segment's Text (End exclusive). ListLabel is "Your vocabulary" or "Server vocabulary".</summary>
public record CleanFixView(int Start, int End, string HeardAs, string WriteAs, string ListLabel);
