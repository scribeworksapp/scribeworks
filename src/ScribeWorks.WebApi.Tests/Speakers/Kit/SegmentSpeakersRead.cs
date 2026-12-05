namespace ScribeWorks.WebApi.Tests.Speakers.Kit;

// One line's Machine, Hand and effective speaker, as ids and as speaker numbers (null for none).
public sealed record SegmentSpeakersRead(
    int Index,
    Guid? MachineSpeakerId,
    int? MachineNumber,
    Guid? HandSpeakerId,
    int? HandNumber,
    Guid? EffectiveSpeakerId,
    int? EffectiveNumber);
