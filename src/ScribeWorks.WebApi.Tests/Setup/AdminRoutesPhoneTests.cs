using System.Net;
using ScribeWorks.WebApi.Tests.DeviceSessions;

namespace ScribeWorks.WebApi.Tests.Setup;

// D25: an admin's phone session reaches all three routes through /api/app, where the phone calls them.
[TestFixture]
public class AdminRoutesPhoneTests : DeviceSignInFixture
{
    [Test]
    public async Task AdminRoutes_WhenPhoneAdmin_Are200()
    {
        using var phone = PhoneWith(SecretOf(await SignInPhoneAsync(Client)));

        (await phone.GetAsync("/api/app/admin/setup")).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await SetupRoutes.GetSignUpAsync(phone, "/api/app")).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await SetupRoutes.PutSignUpAsync(phone, "approval", ["example.com"], "/api/app")).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await SetupRoutes.QuickSetupAsync(phone, "openrouter", "example-key-3f9a", null, "/api/app")).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task AdminRoutes_WhenPhoneMember_Are403()
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("phone.member.setup@example.test"));
        using var phone = PhoneWith(SecretOf(await SignInPhoneAsync(member)));

        (await phone.GetAsync("/api/app/admin/setup")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await SetupRoutes.GetSignUpAsync(phone, "/api/app")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await SetupRoutes.QuickSetupAsync(phone, "openrouter", "example-key-3f9a", null, "/api/app")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }
}
