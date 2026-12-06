namespace ScribeWorks.WebApi.Features.Accounts.SignIn;

// SCRIBEWORKS_ADMIN_EMAIL and whether that person has signed in yet, as a label such as "joel@acme.example (done)".
public sealed record SignInFirstAdminView(string Email, string Label);
