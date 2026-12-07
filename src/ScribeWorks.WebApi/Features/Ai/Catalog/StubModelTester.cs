using System.Text.Json;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Contracts;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Ai.Catalog;

#pragma warning disable S1135
// TODO: replace with the real tester: list the admin's recent recordings, send a short piece of the transcript to the chosen model
// and show its answer. Today it returns the golden reply after checking the model and the recording, and sends nothing.
#pragma warning restore S1135
[RegisterPerRequest(For = typeof(IModelTester))]
public class StubModelTester(AppDbContext db, ICurrentUser currentUser) : IModelTester
{
    private static readonly IReadOnlyList<SampleRecordingView> SAMPLES = JsonSerializer.Deserialize<IReadOnlyList<SampleRecordingView>>(SAMPLES_JSON, JsonSerializerOptions.Web)!;
    private static readonly ModelTestView TEST_RESULT = JsonSerializer.Deserialize<ModelTestView>(TEST_RESULT_JSON, JsonSerializerOptions.Web)!;

    public Task<IReadOnlyList<SampleRecordingView>> SamplesAsync() => Task.FromResult(SAMPLES);

    public async Task<ModelTestView> TestAsync(ModelTestRequest request)
    {
        var known = await db.LlmModels.AnyAsync(m => m.ProviderId == request.Model.ProviderId && m.ModelId == request.Model.ModelId && m.GoneAt == null
            && db.LlmProviders.Any(p => p.Id == m.ProviderId && p.DeletedAt == null));
        if (!known)
        {
            throw new BadRequestException("unknown_model", "model");
        }

        var userId = currentUser.Id;
        if (!await db.Recordings.AnyAsync(r => r.Id == request.RecordingId && r.UserId == userId && r.DeletedAt == null))
        {
            throw new NotFoundException("not_found");
        }

        return TEST_RESULT;
    }

    private const string SAMPLES_JSON = """
[
  {
    "id": "0193b2f4-1111-7000-8000-000000000001",
    "label": "Weekly team sync · 12:40"
  },
  {
    "id": "0193b2f4-1111-7000-8000-000000000002",
    "label": "Candidate interview, backend · 58:40"
  }
]
""";

    private const string TEST_RESULT_JSON = """
{
  "answeredLabel": "Answered in 3.4 s",
  "usageLabel": "2,914 in · 286 out · $0.0043",
  "sections": [
    {
      "heading": "Overview",
      "text": "The team agreed to ship the import screen on Thursday and move the permissions prompt to the first press of Record."
    },
    {
      "heading": "Actions",
      "text": "Priya: update the empty state copy. Tom: check iOS background audio."
    }
  ],
  "note": "≈ per hour: one recorded hour is about 12,000 tokens in and 800 out for a summary."
}
""";
}
