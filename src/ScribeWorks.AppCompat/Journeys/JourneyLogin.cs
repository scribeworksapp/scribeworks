namespace ScribeWorks.AppCompat.Journeys;

// What a journey file needs to sign in (K5): the server, one sign-in code and the PKCE verifier the code was asked with.
public sealed record JourneyLogin(Uri Server, string Code, string Verifier);
