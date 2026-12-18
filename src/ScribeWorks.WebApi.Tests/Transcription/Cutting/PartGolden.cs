namespace ScribeWorks.WebApi.Tests.Transcription.Cutting;

// One part of a recipe: seeded hiss or digital silence.
public sealed record PartGolden(string Kind, int Ms, double Amp, long Seed);
