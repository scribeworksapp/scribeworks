using System.Net;
using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Agents.Connections;

namespace ScribeWorks.WebApi.Tests.Agents.OAuth.Token;

// POST /oauth/token and POST /oauth/revoke: a code becomes an access and refresh token once, bound to its client, redirect
// URI, PKCE verifier and resource; refresh rotates and a replay ends the connection; revoke ends it too, and /mcp stops taking
// the token. Every response is no-store, and every refusal is an RFC 6749 error body.
[TestFixture]
public class TokenTests : OAuthWireFixture
{
    private string _clientId = null!;
    private string _otherClientId = null!;

    [OneTimeSetUp]
    public async Task RegisterClients()
    {
        _clientId = await RegisterClientAsync("Claude");
        _otherClientId = await RegisterClientAsync("Another Agent");
    }

    [Test]
    public async Task Token_WithCodeAndVerifier_ShouldIssuePairAndScope()
    {
        var (code, _) = await CodeAsync(_clientId);

        var body = await OkBodyAsync(await RedeemAsync(_clientId, code));

        body.GetProperty("token_type").GetString().ShouldBe("Bearer");
        body.GetProperty("expires_in").GetInt32().ShouldBe(3600);
        body.GetProperty("scope").GetString().ShouldBe(READ_RENAME);
        var access = body.GetProperty("access_token").GetString().ShouldNotBeNull();
        var refresh = body.GetProperty("refresh_token").GetString().ShouldNotBeNull();
        access.Length.ShouldBeGreaterThanOrEqualTo(43);
        refresh.ShouldNotBe(access);
        (await McpStatusAsync(access)).ShouldBe(HttpStatusCode.OK);
    }

    // The grant is what Allow decided: a connection that kept only Read gets only Read.
    [Test]
    public async Task Token_WhenConnectionHoldsOnlyRead_ShouldReturnThatScope()
    {
        var (code, _) = await CodeAsync(_clientId, scope: "read");

        var body = await OkBodyAsync(await RedeemAsync(_clientId, code));

        body.GetProperty("scope").GetString().ShouldBe("read");
    }

    // A client that leaves resource out gets the one resource there is (RFC 8707), as /oauth/authorize does.
    [Test]
    public async Task Token_WhenResourceLeftOut_ShouldBindToMcp()
    {
        var (code, _) = await CodeAsync(_clientId);

        var body = await OkBodyAsync(await RedeemAsync(_clientId, code, ("resource", null)));

        (await McpStatusAsync(body.GetProperty("access_token").GetString()!)).ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Token_WithWrongVerifier_Should400InvalidGrant()
    {
        var (code, _) = await CodeAsync(_clientId);

        var response = await RedeemAsync(_clientId, code, ("code_verifier", new string('a', 43)));

        (await ErrorAsync(response)).ShouldBe("invalid_grant");
    }

    [Test]
    public async Task Token_WhenWrongClient_ShouldReturnInvalidGrant()
    {
        var (code, _) = await CodeAsync(_clientId);

        (await ErrorAsync(await RedeemAsync(_otherClientId, code))).ShouldBe("invalid_grant");
    }

    [Test]
    public async Task Token_WhenWrongRedirect_ShouldReturnInvalidGrant()
    {
        var (code, _) = await CodeAsync(_clientId);

        var response = await RedeemAsync(_clientId, code, ("redirect_uri", "http://127.0.0.1:33418/elsewhere"));

        (await ErrorAsync(response)).ShouldBe("invalid_grant");
    }

    [Test]
    public async Task Token_WhenWrongResource_ShouldReturnInvalidTarget()
    {
        var (code, _) = await CodeAsync(_clientId);

        var response = await RedeemAsync(_clientId, code, ("resource", "https://elsewhere.example/mcp"));

        (await ErrorAsync(response)).ShouldBe("invalid_target");
    }

    [Test]
    public async Task Token_WhenUnknownClient_ShouldReturnInvalidClient()
    {
        var (code, _) = await CodeAsync(_clientId);

        var response = await RedeemAsync("no-such-client", code);

        (await ErrorAsync(response, HttpStatusCode.Unauthorized)).ShouldBe("invalid_client");
    }

    [TestCase("code")]
    [TestCase("client_id")]
    [TestCase("redirect_uri")]
    [TestCase("code_verifier")]
    [TestCase("grant_type")]
    public async Task Token_WhenParameterMissing_ShouldReturnInvalidRequest(string parameter)
    {
        var (code, _) = await CodeAsync(_clientId);

        (await ErrorAsync(await RedeemAsync(_clientId, code, (parameter, null)))).ShouldBe("invalid_request");
    }

    [Test]
    public async Task Token_WhenGrantTypeUnsupported_ShouldReturnUnsupportedGrantType()
    {
        var (code, _) = await CodeAsync(_clientId);

        (await ErrorAsync(await RedeemAsync(_clientId, code, ("grant_type", "password")))).ShouldBe("unsupported_grant_type");
    }

    // RFC 6749 section 4.1.2: a code is single use, and presenting it again revokes what it was redeemed for.
    [Test]
    public async Task Token_WhenCodeReused_Should400AndRevokeConnection()
    {
        var (code, _) = await CodeAsync(_clientId);
        var first = await OkBodyAsync(await RedeemAsync(_clientId, code));

        var again = await RedeemAsync(_clientId, code);

        (await ErrorAsync(again)).ShouldBe("invalid_grant");
        (await McpStatusAsync(first.GetProperty("access_token").GetString()!)).ShouldBe(HttpStatusCode.Unauthorized);
        (await ErrorAsync(await RefreshAsync(_clientId, first.GetProperty("refresh_token").GetString()!))).ShouldBe("invalid_grant");
    }

    // A replay of a code the first redeem spent on a failed binding has no tokens to revoke, but it still ends that code's
    // connection and leaves every other connection alone.
    [Test]
    public async Task Token_WhenRefusedCodeReused_ShouldLeaveOtherConnectionsAlone()
    {
        const string OWNER = "refused-code-reused@example.test";
        var (access, _, _) = await TokensAsync(_clientId);
        var (code, connectionId) = await CodeAsync(_clientId, email: OWNER);
        await RedeemAsync(_clientId, code, ("code_verifier", new string('a', 43)));
        (await ConnectionsOfAsync(OWNER)).ShouldContain(c => c.Id == connectionId);

        (await ErrorAsync(await RedeemAsync(_clientId, code))).ShouldBe("invalid_grant");

        (await ConnectionsOfAsync(OWNER)).ShouldNotContain(c => c.Id == connectionId);
        (await McpStatusAsync(access)).ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Token_WhenCodeIsReplayed_ShouldRevokeTheConnection()
    {
        const string OWNER = "replayed-code@example.test";
        var (code, connectionId) = await CodeAsync(_clientId, email: OWNER);
        await OkBodyAsync(await RedeemAsync(_clientId, code));
        (await ConnectionsOfAsync(OWNER)).ShouldContain(c => c.Id == connectionId);

        (await ErrorAsync(await RedeemAsync(_clientId, code))).ShouldBe("invalid_grant");

        (await ConnectionsOfAsync(OWNER)).ShouldNotContain(c => c.Id == connectionId);
    }

    [Test]
    public async Task Refresh_ShouldRotate()
    {
        var (access, refresh, _) = await TokensAsync(_clientId);

        var body = await OkBodyAsync(await RefreshAsync(_clientId, refresh));

        var rotatedAccess = body.GetProperty("access_token").GetString().ShouldNotBeNull();
        var rotatedRefresh = body.GetProperty("refresh_token").GetString().ShouldNotBeNull();
        rotatedAccess.ShouldNotBe(access);
        rotatedRefresh.ShouldNotBe(refresh);
        body.GetProperty("token_type").GetString().ShouldBe("Bearer");
        body.GetProperty("expires_in").GetInt32().ShouldBe(3600);
        body.GetProperty("scope").GetString().ShouldBe(READ_RENAME);
        (await McpStatusAsync(rotatedAccess)).ShouldBe(HttpStatusCode.OK);
        await OkBodyAsync(await RefreshAsync(_clientId, rotatedRefresh));
    }

    [Test]
    public async Task Refresh_WhenReplayed_Should400AndRevoke()
    {
        var (_, refresh, _) = await TokensAsync(_clientId);
        var rotated = await OkBodyAsync(await RefreshAsync(_clientId, refresh));

        var replay = await RefreshAsync(_clientId, refresh);

        (await ErrorAsync(replay)).ShouldBe("invalid_grant");
        (await McpStatusAsync(rotated.GetProperty("access_token").GetString()!)).ShouldBe(HttpStatusCode.Unauthorized);
        (await ErrorAsync(await RefreshAsync(_clientId, rotated.GetProperty("refresh_token").GetString()!))).ShouldBe("invalid_grant");
    }

    [Test]
    public async Task Refresh_WhenConnectionRevoked_Should400()
    {
        var (_, refresh, connectionId) = await TokensAsync(_clientId);
        await AgentConnectionsHelper.InScopeAsync(this, async services =>
        {
            await services.GetRequiredService<IAgentConnections>().RevokeConnectionAsync(connectionId);
            return true;
        });

        (await ErrorAsync(await RefreshAsync(_clientId, refresh))).ShouldBe("invalid_grant");
    }

    // Another client's attempt neither spends the token nor revokes the connection.
    [Test]
    public async Task Refresh_WhenOtherClient_ShouldReturnInvalidGrant()
    {
        var (access, refresh, _) = await TokensAsync(_clientId);

        (await ErrorAsync(await RefreshAsync(_otherClientId, refresh))).ShouldBe("invalid_grant");

        (await McpStatusAsync(access)).ShouldBe(HttpStatusCode.OK);
        await OkBodyAsync(await RefreshAsync(_clientId, refresh));
    }

    [Test]
    public async Task Revoke_ShouldEndTheConnection()
    {
        const string OWNER = "revoked-agent@example.test";
        var (access, refresh, connectionId) = await TokensAsync(_clientId, email: OWNER);
        (await McpStatusAsync(access)).ShouldBe(HttpStatusCode.OK);

        var response = await RevokeAsync(access);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await McpStatusAsync(access)).ShouldBe(HttpStatusCode.Unauthorized);
        (await ErrorAsync(await RefreshAsync(_clientId, refresh))).ShouldBe("invalid_grant");
        (await ConnectionsOfAsync(OWNER)).ShouldNotContain(c => c.Id == connectionId);
    }

    [Test]
    public async Task Revoke_WhenGivenTheRefreshToken_ShouldEndTheConnection()
    {
        var (access, refresh, _) = await TokensAsync(_clientId);

        (await RevokeAsync(refresh)).StatusCode.ShouldBe(HttpStatusCode.OK);

        (await McpStatusAsync(access)).ShouldBe(HttpStatusCode.Unauthorized);
    }

    // RFC 7009 section 2.2: an invalid token still gets 200.
    [Test]
    public async Task Revoke_WhenUnknownToken_ShouldReturn200()
    {
        var response = await RevokeAsync("not-a-token");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        response.Headers.CacheControl!.NoStore.ShouldBeTrue();
    }

    [Test]
    public async Task Revoke_WhenNoToken_ShouldReturnInvalidRequest()
    {
        var response = await AnonymousClient.PostAsync("/oauth/revoke", new FormUrlEncodedContent([]));

        (await ErrorAsync(response)).ShouldBe("invalid_request");
    }

    [Test]
    public async Task TokenResponse_ShouldBeNoStore()
    {
        var (code, _) = await CodeAsync(_clientId);
        var ok = await RedeemAsync(_clientId, code);
        var refused = await RedeemAsync(_clientId, "not-a-code");

        foreach (var response in new[] { ok, refused })
        {
            response.Headers.CacheControl.ShouldNotBeNull().NoStore.ShouldBeTrue();
            response.Headers.Pragma.ToString().ShouldBe("no-cache");
            response.Content.Headers.ContentType!.MediaType.ShouldBe("application/json");
        }
        ok.StatusCode.ShouldBe(HttpStatusCode.OK);
        refused.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    // An agent's real traffic (a redeem, refreshes about hourly, a revoke) is far below the budget: a whole minute's worth
    // of requests from one address all go through, token and revoke alike.
    [Test]
    public async Task Token_WhenUpToSixtyRequestsAMinuteFromOneAddress_ShouldServeThemAll()
    {
        var (access, refresh, _) = await TokensAsync(_clientId);
        var rotated = await OkBodyAsync(await RefreshAsync(_clientId, refresh));
        for (var i = 2; i < 59; i++)
        {
            (await RevokeAsync("not-a-token")).StatusCode.ShouldBe(HttpStatusCode.OK, $"request {i + 1}");
        }

        (await RevokeAsync(rotated.GetProperty("refresh_token").GetString()!)).StatusCode.ShouldBe(HttpStatusCode.OK);

        (await McpStatusAsync(access)).ShouldBe(HttpStatusCode.Unauthorized);
    }

    // POST /oauth/token and /oauth/revoke share one budget per address; past it, both get 429 with Retry-After and an
    // RFC 6749 error body (still no-store) until the window passes.
    [Test]
    public async Task Token_WhenOverSixtyAMinuteFromOneAddress_ShouldReturn429UntilTheWindowPasses()
    {
        for (var i = 0; i < 60; i++)
        {
            (await RevokeAsync("not-a-token")).StatusCode.ShouldBe(HttpStatusCode.OK, $"request {i + 1}");
        }
        var (code, _) = await CodeAsync(_clientId);

        var refusedToken = await RedeemAsync(_clientId, code);
        var refusedRevoke = await RevokeAsync("not-a-token");

        foreach (var refused in new[] { refusedToken, refusedRevoke })
        {
            (await ErrorAsync(refused, HttpStatusCode.TooManyRequests)).ShouldBe("too_many_requests");
            refused.Headers.RetryAfter.ShouldNotBeNull().Delta.ShouldBe(TimeSpan.FromMinutes(1));
            refused.Headers.CacheControl.ShouldNotBeNull().NoStore.ShouldBeTrue();
        }
        Clock.Advance(TimeSpan.FromMinutes(1));
        await OkBodyAsync(await RedeemAsync(_clientId, code));
    }

    // RFC 6749 section 3.2: no parameter appears twice, so a second value can't be smuggled past a check that read the first.
    [TestCase("code")]
    [TestCase("client_id")]
    [TestCase("code_verifier")]
    [TestCase("grant_type")]
    public async Task Token_WhenParameterRepeated_ShouldReturnInvalidRequest(string parameter)
    {
        var (code, _) = await CodeAsync(_clientId);
        var fields = RedeemFields(_clientId, code);
        fields.Add(KeyValuePair.Create(parameter, fields.First(f => f.Key == parameter).Value));

        var response = await AnonymousClient.PostAsync("/oauth/token", new FormUrlEncodedContent(fields));

        (await ErrorAsync(response)).ShouldBe("invalid_request");
        response.Headers.CacheControl.ShouldNotBeNull().NoStore.ShouldBeTrue();
        await OkBodyAsync(await RedeemAsync(_clientId, code));
    }

    [Test]
    public async Task Revoke_WhenTokenRepeated_ShouldReturnInvalidRequest()
    {
        var (access, _, _) = await TokensAsync(_clientId);

        var response = await AnonymousClient.PostAsync("/oauth/revoke", new FormUrlEncodedContent([KeyValuePair.Create("token", "not-a-token"), KeyValuePair.Create("token", access)]));

        (await ErrorAsync(response)).ShouldBe("invalid_request");
        (await McpStatusAsync(access)).ShouldBe(HttpStatusCode.OK);
    }

    // Only application/x-www-form-urlencoded (RFC 6749 section 4.1.3); the code isn't spent by a refused body.
    [Test]
    public async Task Token_WhenMultipartFormData_ShouldReturnInvalidRequest()
    {
        var (code, _) = await CodeAsync(_clientId);
        using var multipart = new MultipartFormDataContent();
        foreach (var (name, value) in RedeemFields(_clientId, code))
        {
            multipart.Add(new StringContent(value), name);
        }

        var response = await AnonymousClient.PostAsync("/oauth/token", multipart);

        (await ErrorAsync(response)).ShouldBe("invalid_request");
        response.Headers.CacheControl.ShouldNotBeNull().NoStore.ShouldBeTrue();
        await OkBodyAsync(await RedeemAsync(_clientId, code));
    }

    [Test]
    public async Task Token_WhenJson_ShouldReturnInvalidRequest()
    {
        var (code, _) = await CodeAsync(_clientId);

        var response = await AnonymousClient.PostAsJsonAsync("/oauth/token", RedeemFields(_clientId, code).ToDictionary(f => f.Key, f => f.Value));

        (await ErrorAsync(response)).ShouldBe("invalid_request");
        response.Headers.CacheControl.ShouldNotBeNull().NoStore.ShouldBeTrue();
        await OkBodyAsync(await RedeemAsync(_clientId, code));
    }

    [Test]
    public async Task Revoke_WhenMultipartFormData_ShouldReturnInvalidRequest()
    {
        var (access, _, _) = await TokensAsync(_clientId);
        using var multipart = new MultipartFormDataContent { { new StringContent(access), "token" } };

        var response = await AnonymousClient.PostAsync("/oauth/revoke", multipart);

        (await ErrorAsync(response)).ShouldBe("invalid_request");
        response.Headers.CacheControl.ShouldNotBeNull().NoStore.ShouldBeTrue();
        (await McpStatusAsync(access)).ShouldBe(HttpStatusCode.OK);
    }

    // A form over the framework's limits (here 1,025 values, one more than it reads) is the client's mistake: 400
    // invalid_request, still no-store, not a 500. The code isn't spent.
    [Test]
    public async Task Token_WhenFormOverTheFrameworkLimits_ShouldReturnInvalidRequest()
    {
        var (code, _) = await CodeAsync(_clientId);
        var fields = RedeemFields(_clientId, code);
        fields.AddRange(Enumerable.Range(0, 1_025 - fields.Count).Select(i => KeyValuePair.Create($"extra{i}", "x")));

        var response = await AnonymousClient.PostAsync("/oauth/token", new FormUrlEncodedContent(fields));

        (await ErrorAsync(response)).ShouldBe("invalid_request");
        response.Headers.CacheControl.ShouldNotBeNull().NoStore.ShouldBeTrue();
        await OkBodyAsync(await RedeemAsync(_clientId, code));
    }

    // A charset parameter on the right media type is fine.
    [Test]
    public async Task Token_WhenFormUrlEncodedWithCharset_ShouldReturnTokens()
    {
        var (code, _) = await CodeAsync(_clientId);
        using var form = new FormUrlEncodedContent(RedeemFields(_clientId, code));
        form.Headers.ContentType!.CharSet = "utf-8";

        var body = await OkBodyAsync(await AnonymousClient.PostAsync("/oauth/token", form));

        body.GetProperty("token_type").GetString().ShouldBe("Bearer");
    }

    // A connection that ended between Allow and the redeem (a rejection or a revoke) gets no tokens, and nothing brings any back.
    [Test]
    public async Task Token_WhenConnectionRevokedAfterCodeIssued_ShouldIssueNoTokens()
    {
        var (code, connectionId) = await CodeAsync(_clientId);
        await AgentConnectionsHelper.InScopeAsync(this, async services =>
        {
            await services.GetRequiredService<IAgentConnections>().RevokeConnectionAsync(connectionId);
            return true;
        });

        (await ErrorAsync(await RedeemAsync(_clientId, code))).ShouldBe("invalid_grant");
    }
}
