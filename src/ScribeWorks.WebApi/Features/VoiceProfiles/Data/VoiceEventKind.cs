namespace ScribeWorks.WebApi.Features.VoiceProfiles.Data;

// What happened to a person's voice profile. Stored by name.
public enum VoiceEventKind
{
    Consented,
    Created,
    Remade,
    Deleted,
    DeletedBySwitchOff,
    Expired,
    RemovedWithAccount,
    SwitchedOn,
    SwitchedOff,
    SharedConsented,
    SharedStopped,
    SharedSwitchedOn,
    SharedSwitchedOff,
    SharedPlacesChanged,
}
