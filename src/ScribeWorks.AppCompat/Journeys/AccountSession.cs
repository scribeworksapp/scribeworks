using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.WebUtilities;

namespace ScribeWorks.AppCompat.Journeys;

// The test account signed in on one server, the way dev-run.mjs and the website do it: a password sign-in, then one device
// sign-in code per call to NewLoginAsync.
public sealed class AccountSession : IDisposable
{
    private readonly HttpClient _http;
    private readonly Uri _server;
    private readonly string _cookie;

    private AccountSession(HttpClient http, Uri server, string cookie)
    {
        _http = http;
        _server = server;
        _cookie = cookie;
    }

    public static async Task<AccountSession> SignInAsync(Uri server, string email, string password, CancellationToken ct)
    {
        // No cookie jar: the session cookie is passed by hand, so two sessions never share one.
        var http = new HttpClient(new SocketsHttpHandler { UseCookies = false }) { BaseAddress = server };
        try
        {
            using var response = await SendAsync(() => http.PostAsJsonAsync("/api/auth/password", new { email, password, returnTo = "/" }, ct), server);
            if (!response.IsSuccessStatusCode)
            {
                throw new JourneyServerException($"Password sign-in on {server} answered {(int)response.StatusCode}. The server needs SCRIBEWORKS_TEST_USER_EMAIL and SCRIBEWORKS_TEST_USER_PASSWORD.");
            }

            var cookie = string.Join("; ", response.Headers.TryGetValues("Set-Cookie", out var values) ? values.Select(v => v.Split(';')[0]) : []);
            return new AccountSession(http, server, cookie);
        }
        catch
        {
            http.Dispose();
            throw;
        }
    }

    public async Task<JourneyLogin> NewLoginAsync(CancellationToken ct)
    {
        var verifier = WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32));
        var challenge = WebEncoders.Base64UrlEncode(SHA256.HashData(Encoding.ASCII.GetBytes(verifier)));
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/auth/device-sessions/codes")
        {
            Content = JsonContent.Create(new { challenge, state = WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(12)), deviceName = "Journey" }),
        };
        request.Headers.Add("Cookie", _cookie);
        request.Headers.Add("Origin", _server.GetLeftPart(UriPartial.Authority));
        using var response = await SendAsync(() => _http.SendAsync(request, ct), _server);
        if (!response.IsSuccessStatusCode)
        {
            throw new JourneyServerException($"Asking {_server} for a sign-in code answered {(int)response.StatusCode}.");
        }

        using var body = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(ct), cancellationToken: ct);
        var url = new Uri(body.RootElement.GetProperty("openAppUrl").GetString()!);
        var code = QueryHelpers.ParseQuery(url.Query)["code"].ToString();
        return new JourneyLogin(_server, code, verifier);
    }

    // An address that can't be reached is the check not running (2), not a crash.
    private static async Task<HttpResponseMessage> SendAsync(Func<Task<HttpResponseMessage>> send, Uri server)
    {
        try
        {
            return await send();
        }
        catch (HttpRequestException e)
        {
            throw new JourneyServerException($"{server} could not be reached: {e.Message}");
        }
    }

    public void Dispose() => _http.Dispose();
}
