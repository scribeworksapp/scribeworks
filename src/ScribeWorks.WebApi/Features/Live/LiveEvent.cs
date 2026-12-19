using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.Live;

// A change a screen should re-read for (contract L1). Ids only: never a title, a name or any other text. ILiveEvents
// serialises it as this base type, so "type" is always written; the golden files are in src/contracts/live/.
[JsonPolymorphic(TypeDiscriminatorPropertyName = "type")]
[JsonDerivedType(typeof(RecordingChanged), "recordingChanged")]
[JsonDerivedType(typeof(RecordingDeleted), "recordingDeleted")]
[JsonDerivedType(typeof(DevicesChanged), "devicesChanged")]
[JsonDerivedType(typeof(AccountChanged), "accountChanged")]
[JsonDerivedType(typeof(PeopleChanged), "peopleChanged")]
[JsonDerivedType(typeof(TranscriptionChanged), "transcriptionChanged")]
public abstract record LiveEvent;
