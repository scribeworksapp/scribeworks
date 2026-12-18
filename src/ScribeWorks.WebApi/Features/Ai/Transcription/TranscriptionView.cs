namespace ScribeWorks.WebApi.Features.Ai.Transcription;

/// <summary>POST /api/transcriptions answers with what OpenAI's verbose_json answer has that a phone needs: the text and the language the model heard, as it named it (null when it didn't say).</summary>
public record TranscriptionView(string Text, string? Language);
