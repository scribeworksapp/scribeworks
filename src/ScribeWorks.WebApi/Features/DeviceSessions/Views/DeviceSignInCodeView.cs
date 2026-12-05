namespace ScribeWorks.WebApi.Features.DeviceSessions.Views;

// The minted code's hand-back to the app (code-response.json):
// scribeworks://signed-in?code=<code>&state=<state>&iss=<urlencoded public origin>.
public sealed record DeviceSignInCodeView(string OpenAppUrl);
