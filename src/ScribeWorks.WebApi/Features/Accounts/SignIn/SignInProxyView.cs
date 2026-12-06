namespace ScribeWorks.WebApi.Features.Accounts.SignIn;

// The proxy's settings, read-only, in W15's order. NewPeople says what happens on a first visit.
public sealed record SignInProxyView(string Name, IReadOnlyList<SignInRowView> Rows, string NewPeople);
