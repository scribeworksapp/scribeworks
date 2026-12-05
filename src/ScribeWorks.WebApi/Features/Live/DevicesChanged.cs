namespace ScribeWorks.WebApi.Features.Live;

// The person's device sessions changed: one was created or ended. Not sealed: System.Text.Json refuses polymorphism on
// sealed types.
public record DevicesChanged : LiveEvent;
