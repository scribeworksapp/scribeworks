using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Cleanup;

namespace ScribeWorks.WebApi.Tests.CleanupSettings;

[TestFixture]
public class CleanupSettingsTests : CleanupFixture
{
    private const string SETTINGS = "/api/settings/cleanup";

    [Test]
    public async Task GetCleanupSettings_ForANewPerson_ShouldShowTheDefaults()
    {
        using var person = ClientFor(await TestUsers.ApprovedAsync("settings-new@example.test"));

        var view = (await person.GetFromJsonAsync<JsonNode>(SETTINGS))!;

        view["autoCleanUp"]!.GetValue<bool>().ShouldBeTrue();
        view["openIn"]!.GetValue<string>().ShouldBe("clean");
        view["defaultMode"]!.GetValue<string>().ShouldBe("light");
        view["modes"]!.AsArray().Select(m => m!["id"]!.GetValue<string>()).ShouldBe(["verbatim", "light", "polished"]);
    }

    [Test]
    public async Task PutCleanupSettings_ShouldSaveForThatPersonOnly()
    {
        using var person = ClientFor(await TestUsers.ApprovedAsync("settings-save@example.test"));
        using var other = ClientFor(await TestUsers.ApprovedAsync("settings-other@example.test"));

        var response = await person.PutAsJsonAsync(SETTINGS, new { autoCleanUp = false, openIn = "raw", defaultMode = "polished" });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var saved = (await person.GetFromJsonAsync<JsonNode>(SETTINGS))!;
        saved["autoCleanUp"]!.GetValue<bool>().ShouldBeFalse();
        saved["openIn"]!.GetValue<string>().ShouldBe("raw");
        saved["defaultMode"]!.GetValue<string>().ShouldBe("polished");
        (await other.GetFromJsonAsync<JsonNode>(SETTINGS))!["defaultMode"]!.GetValue<string>().ShouldBe("light");
    }

    [Test]
    public async Task PutCleanupSettings_WhenAFieldIsLeftOut_ShouldKeepIt()
    {
        using var person = ClientFor(await TestUsers.ApprovedAsync("settings-partial@example.test"));
        await person.PutAsJsonAsync(SETTINGS, new { openIn = "raw", defaultMode = "verbatim" });

        var response = await person.PutAsJsonAsync(SETTINGS, new { autoCleanUp = false });

        var view = (await response.Content.ReadFromJsonAsync<JsonNode>())!;
        view["autoCleanUp"]!.GetValue<bool>().ShouldBeFalse();
        view["openIn"]!.GetValue<string>().ShouldBe("raw");
        view["defaultMode"]!.GetValue<string>().ShouldBe("verbatim");
    }

    [Test]
    public async Task PutCleanupSettings_WhenModeIsUnknown_ShouldReturnAFieldError()
    {
        var response = await Client.PutAsJsonAsync(SETTINGS, new { defaultMode = "dramatic" });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadFromJsonAsync<JsonNode>())!["field"]!.GetValue<string>().ShouldBe("defaultMode");
    }

    [Test]
    public async Task GetCleanupSettings_WhenNoModelIsSet_ShouldSayNotSetUp()
    {
        await Ai.ClearTasksAsync();

        var model = (await Client.GetFromJsonAsync<JsonNode>(SETTINGS))!["model"]!;

        model["state"]!.GetValue<string>().ShouldBe("notSetUp");
        model["address"].ShouldBeNull();
        model["label"]!.GetValue<string>().ShouldBe("No AI model yet");
    }

    [Test]
    public async Task Model_WhenCleanupHasItsOwn_ShouldBeTheCleanupTaskModel()
    {
        await Ai.SetUpDefaultAsync("default-model", "Default host");
        var provider = await Ai.ProviderAsync(p => p.Name = "Clean-up host");
        await Ai.ModelAsync(provider.Id, "cleanup-model");
        await Ai.TaskAsync(LlmTask.Cleanup, new ModelRef(provider.Id, "cleanup-model"));

        var model = (await Client.GetFromJsonAsync<JsonNode>(SETTINGS))!["model"]!;

        model["state"]!.GetValue<string>().ShouldBe("working");
        model["label"]!.GetValue<string>().ShouldBe("cleanup-model");
        model["address"]!.GetValue<string>().ShouldBe("Clean-up host");
    }

    [Test]
    public async Task GetCleanupSettings_WhenAModelIsSet_ShouldNameItAndItsAddress()
    {
        await Ai.SetUpDefaultAsync("qwen2.5:14b", "Ollama");

        var view = (await Client.GetFromJsonAsync<JsonNode>(SETTINGS))!;

        view["model"]!["state"]!.GetValue<string>().ShouldBe("working");
        view["model"]!["label"]!.GetValue<string>().ShouldBe("qwen2.5:14b");
        view["model"]!["address"]!.GetValue<string>().ShouldBe("Ollama");
        view["privacyNote"]!.GetValue<string>().ShouldBe("Clean-up sends the transcript's text and your vocabulary to this address. Audio is never sent.");
    }
}
