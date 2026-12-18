namespace ScribeWorks.WebApi.Features.Live;

// Server transcription changed (a model download step, a place change or a job state change), sent to admins so Settings › Transcription
// re-reads. Not sealed: System.Text.Json refuses polymorphism on sealed types.
public record TranscriptionChanged : LiveEvent;
