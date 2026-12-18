using System.ComponentModel.DataAnnotations;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Recordings.Contracts;

/// <summary>
/// The phone asks the server to transcribe the recording (K3). Where is "server". Model is a speech model reference (K2). With it, Segments must be
/// empty, Speakers null, and Language and Engine may be null.
/// </summary>
public record TranscribeOnInput(
    [param: Required, PhoneValues("server")] string Where,
    [param: Required] string Model);
