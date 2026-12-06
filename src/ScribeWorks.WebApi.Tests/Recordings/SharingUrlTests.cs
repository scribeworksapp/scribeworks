namespace ScribeWorks.WebApi.Tests.Recordings;

// The recording's link is SCRIBEWORKS_PUBLIC_URL when set, else the request's own origin.
[TestFixture]
public class SharingUrlTests : RecordingsFixture
{
    [Test]
    public async Task Sharing_WhenPublicUrlIsUnset_ShouldUseTheRequestOrigin()
    {
        var id = await CreateAsync(Client, NewRequest("url-unset"));

        var body = await JsonOf(await Client.GetAsync($"/api/recordings/{id}/sharing"));

        body!["url"]!.GetValue<string>().ShouldBe($"{Client.BaseAddress!.GetLeftPart(UriPartial.Authority)}/recordings/{id}");
    }
}

[TestFixture]
public class SharingPublicUrlTests : RecordingsFixture
{
    protected override Dictionary<string, string?> ExtraConfig
    {
        get
        {
            var config = base.ExtraConfig;
            config["SCRIBEWORKS_PUBLIC_URL"] = "https://scribe.acme.example/";
            return config;
        }
    }

    [Test]
    public async Task Sharing_WhenPublicUrlIsSet_ShouldStartWithIt()
    {
        var id = await CreateAsync(Client, NewRequest("url-set"));

        var body = await JsonOf(await Client.GetAsync($"/api/recordings/{id}/sharing"));

        body!["url"]!.GetValue<string>().ShouldBe($"https://scribe.acme.example/recordings/{id}");
    }
}
