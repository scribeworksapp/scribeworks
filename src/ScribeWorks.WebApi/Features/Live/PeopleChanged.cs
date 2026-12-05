namespace ScribeWorks.WebApi.Features.Live;

// The list of people changed (a sign-up, an approval or a rejection), sent to admins. Not sealed: System.Text.Json refuses
// polymorphism on sealed types.
public record PeopleChanged : LiveEvent;
