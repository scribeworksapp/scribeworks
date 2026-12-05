namespace ScribeWorks.WebApi.Infrastructure.Identity.Google;

// GET /api/auth/options: what the sign-in page offers. Google is false when sign-in isn't set up on this server.
public sealed record AuthOptionsView(bool Google);
