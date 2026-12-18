namespace ScribeWorks.WebApi.Features.Transcription.Requests;

// The model a server run will use, and why it is not the one asked for (S2, S3).
public record SpeechModelPick(string Ref, string? Note);

// Turns the model a phone asked for into one the server offers right now.
public interface ISpeechModelChoice
{
    // requested null means "the server's choice": the default, with no note. A model that is not offered, or a cloud model
    // while cloud speech models are off or before this person agreed to its provider, is replaced by the default with a note.
    // 409 server_transcription_off when the admin switch is off or nothing this person can use is offered.
    Task<SpeechModelPick> ChooseAsync(string? requested);
}
