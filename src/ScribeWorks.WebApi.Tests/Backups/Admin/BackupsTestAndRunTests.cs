using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Tests.Contracts;
using ScribeWorks.WebApi.Tests.Recordings.Blobs;
using ScribeWorks.WebApi.Tests.Support;
using ShipLean.Backups;
using ShipLean.Backups.Locking;

namespace ScribeWorks.WebApi.Tests.Backups.Admin;

using static BackupsApi;

[TestFixture]
public class BackupsTestAndRunTests
{
    [Test]
    public async Task Test_WhenTheFolderIsThere_ShouldSucceedAndSaveNothing()
    {
        using var host = await StartAsync();

        var result = await TestDestinationAsync(host, Folder(host));

        result["ok"]!.GetValue<bool>().ShouldBeTrue(result.ToJsonString());
        host.Keys().ShouldBeEmpty();
        (await PageAsync(host))["status"]!["kind"]!.GetValue<string>().ShouldBe("notSetUp");
    }

    [Test]
    public async Task Test_WhenTheFolderIsNotThere_ShouldSayWhichStepFailed()
    {
        using var host = await StartAsync();
        var request = Folder(host);
        request["folderPath"] = Path.Combine(host.DestinationFolder, "missing");

        var result = await TestDestinationAsync(host, request);

        result["ok"]!.GetValue<bool>().ShouldBeFalse();
        result["message"]!.GetValue<string>().ShouldContain("write");
        ContractShape.AssertMatches(result, "backups/test-failed.json");
    }

    [Test]
    [RequiresTestS3]
    public async Task Test_WhenTheBucketIsThere_ShouldSucceedWithTheSavedSecret()
    {
        var bucket = await S3TestBuckets.NewBucketAsync();
        try
        {
            using var host = await StartAsync();
            var request = S3(bucket.SecretKey);
            request["bucket"] = bucket.Bucket;
            request["endpointUrl"] = bucket.ServiceUrl!.ToString();
            request["accessKeyId"] = bucket.AccessKey;
            await SaveAsync(host, request);
            request["secretKey"] = null;

            var result = await TestDestinationAsync(host, request);

            result["ok"]!.GetValue<bool>().ShouldBeTrue(result.ToJsonString());
            result["message"]!.GetValue<string>().ShouldContain(bucket.Bucket);
        }
        finally
        {
            await S3TestBuckets.DeleteBucketAsync(bucket);
        }
    }

    [Test]
    public async Task Run_WhenSetUp_ShouldAnswer202WithTheRunByTheAdmin()
    {
        using var host = await StartAsync();
        await SaveAsync(host, Folder(host));

        var response = await host.Client.PostAsync($"{API}/run", null);
        var page = (await response.Content.ReadFromJsonAsync<JsonNode>())!;
        await host.WaitUntilIdleAsync();

        response.StatusCode.ShouldBe(HttpStatusCode.Accepted);
        ContractShape.AssertMatches(page, "backups/page-running.json");
        page["history"]![0]!["byLabel"]!.GetValue<string>().ShouldBe("admin");
        page["history"]![0]!["state"]!.GetValue<string>().ShouldBeOneOf("running", "succeeded");
        var after = await PageAsync(host);
        after["status"]!["kind"]!.GetValue<string>().ShouldBe("ok");
        after["status"]!["text"]!.GetValue<string>()
            .ShouldBe("Last backup 1 Jan 2027, 09:00 UTC. Next one 2 Jan 2027, 02:00 UTC.");
        after["history"]![0]!["note"]!.GetValue<string>().ShouldStartWith("scribeworks-20270101T090000Z-");
    }

    [Test]
    public async Task Run_WhenNothingIsSetUp_ShouldAnswer409()
    {
        using var host = await StartAsync();

        (await ConflictAsync(await host.Client.PostAsync($"{API}/run", null))).ShouldBe("Set up backups first.");
    }

    [Test]
    public async Task Run_WhenOneIsRunning_ShouldAnswer409()
    {
        using var host = await StartAsync();
        await SaveAsync(host, Folder(host));
        await using var lease = await host.Services.GetRequiredService<IBackupLock>().TryTakeAsync(CancellationToken.None);
        lease.ShouldNotBeNull();

        (await ConflictAsync(await host.Client.PostAsync($"{API}/run", null))).ShouldBe("A backup is already running.");
    }

    private static async Task<JsonNode> TestDestinationAsync(Support.BackupsTestHost host, JsonObject request)
    {
        var response = await host.Client.PostAsJsonAsync($"{API}/test", request);
        var body = await response.Content.ReadAsStringAsync();
        response.StatusCode.ShouldBe(HttpStatusCode.OK, body);
        return JsonNode.Parse(body)!;
    }

    private static async Task<string> ConflictAsync(HttpResponseMessage response)
    {
        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        return (await response.Content.ReadFromJsonAsync<JsonNode>())!["error"]!.GetValue<string>();
    }
}
