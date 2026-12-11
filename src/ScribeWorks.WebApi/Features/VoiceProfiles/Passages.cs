namespace ScribeWorks.WebApi.Features.VoiceProfiles;

/// <summary>The three passages a person reads to make a voice profile: everyday, about 30 words, no digits, nothing about voices.</summary>
public static class Passages
{
    public static readonly IReadOnlyList<string> All =
    [
        "The train to the coast leaves at twenty past nine. If it's sunny, we'll walk along the cliffs to the lighthouse and have lunch at the café by the harbour.",
        "On Saturday morning we picked up fresh bread from the corner bakery and carried it down to the river. A few small boats drifted past while we sat on the wall and shared an apple.",
        "My neighbour grows tomatoes behind the old garage, and every summer she leaves a basket by our gate. We usually cook them with garlic and a little oil, then eat outside.",
    ];
}
