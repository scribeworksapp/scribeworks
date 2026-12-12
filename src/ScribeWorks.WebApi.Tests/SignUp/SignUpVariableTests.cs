using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Accounts.SignUp;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Tests.Contracts;
using ScribeWorks.WebApi.Tests.Setup;

namespace ScribeWorks.WebApi.Tests.SignUp;

// D12: a variable that is set wins over what is stored, and locks its part. Here the mode is a variable (invite only) while
// an older saved value says approval, and the domains are free.
[TestFixture]
public class SignUpVariableTests : SetupHostFixture
{
    protected override Dictionary<string, string?> MoreConfig => new() { [SignUpSettings.SIGNUP_ENABLED_KEY] = "false" };

    [OneTimeSetUp]
    public async Task StoreApproval()
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        (await db.ServerSettings.SingleAsync(s => s.Id == ServerSettings.ROW_ID)).SignUpMode = SignUpSettings.MODE_APPROVAL;
        await db.SaveChangesAsync();
    }

    [Test]
    public async Task SignUp_WhenVariableSet_WinsAndLocks()
    {
        var body = await SetupRoutes.BodyAsync(await SetupRoutes.GetSignUpAsync(Client));

        body["mode"]!.GetValue<string>().ShouldBe("invite_only");
        body["modeLocked"]!.GetValue<bool>().ShouldBeTrue();
        using var change = await SetupRoutes.PutSignUpAsync(Client, "approval", []);
        change.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        await ContractErrors.AssertShapeAsync(change, "setup/error-locked_by_environment.json");
    }

    [Test]
    public async Task SignUpPut_WhenOnlyDomainsChange_KeepsTheVariableMode()
    {
        using var put = await SetupRoutes.PutSignUpAsync(Client, "invite_only", ["free.example"]);

        put.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await SetupRoutes.BodyAsync(await SetupRoutes.GetSignUpAsync(Client));
        body["mode"]!.GetValue<string>().ShouldBe("invite_only");
        body["allowedDomains"]!.AsArray().Select(d => d!.GetValue<string>()).ShouldBe(["free.example"]);
    }
}
