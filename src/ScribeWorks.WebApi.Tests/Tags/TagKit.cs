using System.Net.Http.Json;
using ScribeWorks.WebApi.Features.Tags.Contracts;

namespace ScribeWorks.WebApi.Tests.Tags;

// Makes tags for a test the way a person does, through the API. Tests never seed tags through the database.
public static class TagKit
{
    public static async Task<Guid> AddAsync(HttpClient person, string name, string description = "", string colour = "#5562d6")
    {
        var response = await person.PostAsJsonAsync("/api/tags", new { name, description, colour });
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<TagRowView>())!.Id;
    }

    public static async Task PutOnAsync(HttpClient person, Guid recordingId, Guid tagId)
        => (await person.PutAsync($"/api/recordings/{recordingId}/tags/{tagId}", null)).EnsureSuccessStatusCode();
}
