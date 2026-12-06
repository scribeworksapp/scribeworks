using System.Text;
using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Features.Summaries.Engine;

// Stage 1's request: the candidates by name and "when to use it", the title and the sampled segments with their times.
public static class DetectPrompt
{
    public static IReadOnlyList<LlmMessage> Build(TranscriptInput transcript, DetectSample sample, IReadOnlyList<DetectCandidate> candidates)
    {
        var system = new StringBuilder();
        system.Append("You decide what kind of recording a transcript is. You are given the start of the transcript and a list of ");
        system.Append("candidate templates, each with a name and when to use it. Judge only on those descriptions.\n\n");
        system.Append("Candidates:\n");
        foreach (var candidate in candidates)
        {
            system.Append("- ").Append(candidate.Name).Append(": ").Append(candidate.WhenToUse).Append('\n');
        }

        system.Append("\nReply with JSON only, in this shape, with one entry for every candidate and no other text:\n");
        system.Append("{\"candidates\":[{\"name\":\"<candidate name exactly as listed>\",\"score\":<0 to 100>}]}\n");
        system.Append("The score is how sure you are, out of 100, that the candidate fits. Use the names exactly as listed.\n");

        var user = new StringBuilder();
        user.Append("Title: ").Append(transcript.Title).Append('\n');
        user.Append("Start of the transcript, ").Append(sample.Label).Append(":\n");
        foreach (var segment in sample.Segments)
        {
            user.Append(TranscriptSplitter.Line(segment)).Append('\n');
        }

        return [new LlmMessage(LlmRole.System, system.ToString()), new LlmMessage(LlmRole.User, user.ToString())];
    }
}
