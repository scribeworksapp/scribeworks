using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.Recordings.Contracts;

/// <summary>
/// The speakers block of C5, shared by POST /api/recordings and PUT /api/recordings/{id}/speakers/phone (C6). Engine is the
/// phone's diarizer (stored as "phone:&lt;engine&gt;"), Expected the People number the person set (null for Auto) and Count how many
/// speakers were found (1 to 50). Owner is which speaker the phone thinks is its owner, or null. At most 20,000 turns. Nothing here carries a validation attribute: PhoneSpeakersRules answers
/// 400 invalid_request, as the framework's own problem-details 400 would not.
/// </summary>
public record PhoneSpeakersInput(
    string Engine,
    int? Expected,
    [property: JsonRequired] int Count,
    IReadOnlyList<PhoneSpeakerName> Names,
    IReadOnlyList<PhoneTurnInput> Turns,
    PhoneOwnerHint? Owner = null);
