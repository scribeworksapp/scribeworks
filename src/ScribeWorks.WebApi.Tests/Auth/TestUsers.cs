using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Accounts;

namespace ScribeWorks.WebApi.Tests.Auth;

// People in each state, set up through IUserAccounts (the one exception to "no reaching past the API"). Each method returns
// the person's email, which ApiTestFixture.ClientFor turns into a signed-in client.
public sealed class TestUsers(IServiceProvider services, string adminEmail)
{
    public Task<string> AdminAsync() => PendingAsync(adminEmail);

    // An approved admin (approved, then made admin through SetRoleAsync).
    public async Task<string> AdminAsync(string email)
    {
        var user = await ProvisionAsync(email);
        await InScopeAsync(async accounts =>
        {
            await accounts.ApproveAsync(user.Id);
            await accounts.SetRoleAsync(user.Id, true);
        });
        return email;
    }

    public async Task<string> ApprovedAsync(string email)
    {
        var user = await ProvisionAsync(email);
        await InScopeAsync(accounts => accounts.ApproveAsync(user.Id));
        return email;
    }

    public async Task<string> PendingAsync(string email)
    {
        await ProvisionAsync(email);
        return email;
    }

    public async Task<string> RejectedAsync(string email)
    {
        var user = await ProvisionAsync(email);
        await InScopeAsync(accounts => accounts.RejectAsync(user.Id));
        return email;
    }

    private Task<User> ProvisionAsync(string email)
        => InScopeAsync(accounts => accounts.SignInAsync(email, email.Split('@')[0], TestAuthHandler.PhotoUrlOf(email)));

    private async Task<T> InScopeAsync<T>(Func<IUserAccounts, Task<T>> action)
    {
        using var scope = services.CreateScope();
        return await action(scope.ServiceProvider.GetRequiredService<IUserAccounts>());
    }

    private Task InScopeAsync(Func<IUserAccounts, Task> action)
        => InScopeAsync(async accounts =>
        {
            await action(accounts);
            return true;
        });
}
