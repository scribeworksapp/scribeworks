namespace ScribeWorks.WebApi.Features.Corrections.Contracts;

/// <summary>A recording with many corrections. No title and no id (D26).</summary>
public record CorrectedRecordingView(string OwnerName, string RecordedLabel, string LengthLabel, string Model, int Corrections);
