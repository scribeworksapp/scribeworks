using System.Net;
using ScribeWorks.WebApi.Features.Summaries.Data;

namespace ScribeWorks.WebApi.Tests.Summaries.Api;

[TestFixture]
public class SummaryDownloadTests : SummaryApiFixture
{
    [Test]
    public async Task Download_WhenBoth_ShouldPutSummaryBeforeTranscript()
    {
        var id = await ReadyAsync("download-both");

        var response = await Client.GetAsync(Url(id, "/download?format=both"));
        var text = await response.Content.ReadAsStringAsync();

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        response.Content.Headers.ContentDisposition!.FileName.ShouldBe("Weekly planning summary and transcript.md");
        text.IndexOf("## Decisions", StringComparison.Ordinal).ShouldBeGreaterThan(-1);
        text.IndexOf("## Decisions", StringComparison.Ordinal).ShouldBeLessThan(text.IndexOf("- Source: Plaud", StringComparison.Ordinal));
        text.ShouldContain("[00:00] word word");
    }

    [Test]
    public async Task Download_WhenMarkdownOrText_ShouldSendTheSummaryOnly()
    {
        var id = await ReadyAsync("download-one");

        var md = await Client.GetAsync(Url(id, "/download?format=md"));
        var txt = await Client.GetAsync(Url(id, "/download?format=txt"));

        md.Content.Headers.ContentType!.MediaType.ShouldBe("text/markdown");
        (await md.Content.ReadAsStringAsync()).ShouldContain("## Decisions");
        txt.Content.Headers.ContentType!.MediaType.ShouldBe("text/plain");
        var plain = await txt.Content.ReadAsStringAsync();
        plain.ShouldContain("Decisions\n- Ship on Monday. (12:18)\n- Marco: Fix the bug. (11:20)");
        plain.ShouldNotContain("#");
        plain.ShouldNotContain("word word");
    }

    [Test]
    public async Task Download_WhenNoSummaryOrBadFormat_ShouldReturn404Or400()
    {
        var id = await CreateAsync(Client, "download-none");

        (await Client.GetAsync(Url(id, "/download?format=md"))).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await Client.GetAsync(Url(id, "/download?format=pdf"))).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    [Test]
    public async Task Download_WhenRunningWithoutText_ShouldReturn404()
    {
        var id = await CreateAsync(Client, "download-running");
        await Seed.SummaryAsync(id, new SummarySpec { State = SummaryState.Queued });

        (await Client.GetAsync(Url(id, "/download?format=txt"))).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }
}
