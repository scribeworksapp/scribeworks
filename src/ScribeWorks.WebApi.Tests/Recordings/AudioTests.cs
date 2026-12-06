using System.Net;
using System.Net.Http.Headers;

namespace ScribeWorks.WebApi.Tests.Recordings;

[TestFixture]
public class AudioTests : RecordingsFixture
{
    [Test]
    public async Task PutAudio_WhenReplayed_ShouldReplace()
    {
        var id = await CreateAsync(Client, NewRequest("audio-replay"));
        (await PutAudioAsync(Client, id, [1, 2, 3])).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        var replay = await PutAudioAsync(Client, id, [9, 8, 7, 6, 5], "audio/ogg");

        replay.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var audio = await Client.GetAsync($"/api/recordings/{id}/audio");
        audio.StatusCode.ShouldBe(HttpStatusCode.OK);
        audio.Content.Headers.ContentType!.MediaType.ShouldBe("audio/ogg");
        (await audio.Content.ReadAsByteArrayAsync()).ShouldBe([9, 8, 7, 6, 5]);
        (await JsonOf(await Client.GetAsync($"/api/recordings/{id}")))!["audioLabel"]!.GetValue<string>().ShouldBe("ogg · 5 B");
    }

    [Test]
    public async Task PutAudio_WhenContentTypeHasParameters_ShouldAccept()
    {
        var id = await CreateAsync(Client, NewRequest("audio-params"));

        var response = await PutAudioAsync(Client, id, [1], "audio/mpeg; charset=binary");

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
    }

    [Test]
    public async Task PutAudio_WhenUnsupportedType_ShouldReturn415()
    {
        var id = await CreateAsync(Client, NewRequest("audio-415"));

        var response = await PutAudioAsync(Client, id, [1, 2, 3], "video/mp4");

        response.StatusCode.ShouldBe((HttpStatusCode)415);
        (await Client.GetAsync($"/api/recordings/{id}/audio")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task PutAudio_WhenOthersRecording_ShouldReturn404()
    {
        var id = await CreateAsync(Client, NewRequest("audio-others"));
        using var other = ClientFor(await TestUsers.ApprovedAsync("audio-other@example.test"));

        var response = await PutAudioAsync(other, id, [1, 2, 3]);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task GetAudio_WhenOthersRecording_ShouldReturn404()
    {
        var id = await CreateAsync(Client, NewRequest("audio-get-others"));
        await PutAudioAsync(Client, id, [1, 2, 3]);
        using var other = ClientFor(await TestUsers.ApprovedAsync("audio-get-other@example.test"));

        (await other.GetAsync($"/api/recordings/{id}/audio")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task GetAudio_WhenRange_ShouldReturn206()
    {
        var id = await CreateAsync(Client, NewRequest("audio-range"));
        await PutAudioAsync(Client, id, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
        var request = new HttpRequestMessage(HttpMethod.Get, $"/api/recordings/{id}/audio");
        request.Headers.Range = new RangeHeaderValue(2, 5);

        var response = await Client.SendAsync(request);

        response.StatusCode.ShouldBe(HttpStatusCode.PartialContent);
        (await response.Content.ReadAsByteArrayAsync()).ShouldBe([2, 3, 4, 5]);
        response.Content.Headers.ContentRange!.ToString().ShouldBe("bytes 2-5/10");
    }

    [Test]
    public async Task GetAudio_WhenDownload_ShouldBeAttachment()
    {
        var id = await CreateAsync(Client, NewRequest("audio-download", title: "Standup"));
        await PutAudioAsync(Client, id, [1, 2, 3]);

        var response = await Client.GetAsync($"/api/recordings/{id}/audio?download=1");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        response.Content.Headers.ContentDisposition!.DispositionType.ShouldBe("attachment");
        response.Content.Headers.ContentDisposition.FileName.ShouldBe("Standup.m4a");
    }

    [Test]
    public async Task GetAudio_WhenNotDownload_ShouldNotBeAttachment()
    {
        var id = await CreateAsync(Client, NewRequest("audio-inline"));
        await PutAudioAsync(Client, id, [1, 2, 3]);

        var response = await Client.GetAsync($"/api/recordings/{id}/audio");

        response.Content.Headers.ContentDisposition.ShouldBeNull();
    }

    [Test]
    public async Task GetAudio_WhenNoneUploaded_ShouldReturn404()
    {
        var id = await CreateAsync(Client, NewRequest("audio-none"));

        var response = await Client.GetAsync($"/api/recordings/{id}/audio");

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task GetAudio_WhenRangeUnsatisfiable_ShouldReturn416()
    {
        var id = await CreateAsync(Client, NewRequest("audio-range-416"));
        await PutAudioAsync(Client, id, [0, 1, 2, 3]);
        var request = new HttpRequestMessage(HttpMethod.Get, $"/api/recordings/{id}/audio");
        request.Headers.Range = new RangeHeaderValue(10, 20);

        var response = await Client.SendAsync(request);

        response.StatusCode.ShouldBe(HttpStatusCode.RequestedRangeNotSatisfiable);
    }

    [Test]
    public async Task GetAudio_WhenIfModifiedSinceIsCurrent_ShouldReturn304()
    {
        var id = await CreateAsync(Client, NewRequest("audio-304"));
        await PutAudioAsync(Client, id, [1, 2, 3, 4]);
        var first = await Client.GetAsync($"/api/recordings/{id}/audio");
        first.EnsureSuccessStatusCode();
        var modified = first.Content.Headers.LastModified.ShouldNotBeNull();

        var request = new HttpRequestMessage(HttpMethod.Get, $"/api/recordings/{id}/audio");
        request.Headers.IfModifiedSince = modified;
        var response = await Client.SendAsync(request);

        response.StatusCode.ShouldBe(HttpStatusCode.NotModified);
    }

    [Test]
    public async Task GetAudio_WhenBlobFileIsMissing_ShouldReturn404()
    {
        var id = await CreateAsync(Client, NewRequest("audio-missing-file"));
        (await PutAudioAsync(Client, id, [1, 2, 3])).EnsureSuccessStatusCode();
        var blobKey = id.ToString("N");
        File.Delete(Path.Combine(BlobPath, blobKey));

        var response = await Client.GetAsync($"/api/recordings/{id}/audio");

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }
}
