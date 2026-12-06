namespace ScribeWorks.WebApi.Features.Accounts;

public sealed record SignInOutcome(SignInResult Result, User? User = null)
{
    public static SignInOutcome Of(SignInResult result) => new(result);
}
