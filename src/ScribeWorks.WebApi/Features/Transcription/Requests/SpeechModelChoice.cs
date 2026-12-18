using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Features.Ai.Providers;
using ScribeWorks.WebApi.Features.Transcription.Data;
using ScribeWorks.WebApi.Features.Transcription.Models;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Transcription.Requests;

[RegisterPerRequest(For = typeof(ISpeechModelChoice))]
public class SpeechModelChoice(AppDbContext db, ICurrentUser currentUser, IProviderStore providers) : ISpeechModelChoice
{
    public const string OFF = "server_transcription_off";

    public const string NOT_OFFERED_NOTE = "Your server's default model is used because the one you picked is no longer offered.";

    public const string CLOUD_OFF_NOTE = "Your server's default model is used because cloud speech models are turned off.";

    public const string NO_CONSENT_NOTE = "Your server's default model is used because you haven't agreed to send audio to the provider of the one you picked.";

    public async Task<SpeechModelPick> ChooseAsync(string? requested)
    {
        var settings = await db.ServerSettings.AsNoTracking().SingleAsync(s => s.Id == ServerSettings.ROW_ID);
        if (!settings.ServerTranscriptionEnabled)
        {
            throw new ConflictException(OFF);
        }

        var offers = await ExistingAsync(await db.SpeechModelOffers.AsNoTracking().Where(o => o.Offered && o.DeletedAt == null).ToListAsync());
        var userId = currentUser.Id;
        var agreed = await db.CloudSpeechConsents.AsNoTracking().Where(c => c.UserId == userId).Select(c => (Guid?)c.ProviderId).ToListAsync();
        // A cloud model can't be reached while the admin's cloud switch is off, whatever its row says, and a person's audio never
        // goes to a provider they haven't agreed to. The phone asks first; this is the check that holds when it didn't.
        var usable = offers.Where(o => !o.IsCloud || (settings.CloudSpeechAllowed && agreed.Contains(o.ProviderId))).OrderBy(o => o.AddedAt).ThenBy(o => o.Ref, StringComparer.Ordinal).ToList();
        if (requested == null)
        {
            return new SpeechModelPick((usable.FirstOrDefault(o => o.IsDefault) ?? usable.FirstOrDefault() ?? throw new ConflictException(OFF)).Ref, null);
        }

        // The ref is parsed and written again, so two spellings of one model are the same model.
        var wanted = SpeechModelRef.TryParse(requested, out var parsed) ? parsed.ToString() : requested;
        // A local model never falls back to a cloud one: audio that was meant to stay on this server doesn't leave it because the
        // model went away. A ref that can't be read counts as local.
        var wantedIsLocal = !(parsed?.IsCloud ?? false);
        var pool = wantedIsLocal ? usable.Where(o => !o.IsCloud).ToList() : usable;
        var fallback = pool.FirstOrDefault(o => o.IsDefault) ?? pool.FirstOrDefault() ?? throw new ConflictException(OFF);
        if (usable.Any(o => o.Ref == wanted))
        {
            return new SpeechModelPick(wanted, null);
        }

        // Offered but not usable is a cloud model, so one of the two reasons above applies.
        var blocked = offers.Any(o => o.Ref == wanted);
        return new SpeechModelPick(fallback.Ref, (blocked, settings.CloudSpeechAllowed) switch
        {
            (true, false) => CLOUD_OFF_NOTE,
            (true, true) => NO_CONSENT_NOTE,
            _ => NOT_OFFERED_NOTE,
        });
    }

    // An offer outlives what it names: the admin can remove a provider, and an update can drop a model from the catalogue. The ids
    // are read without the providers' keys, because a key that can't be read must not stop a recording made for a local model.
    private async Task<List<SpeechModelOffer>> ExistingAsync(List<SpeechModelOffer> offers)
    {
        var known = new HashSet<Guid>();
        if (offers.Any(o => o.IsCloud))
        {
            known.UnionWith(await db.LlmProviders.AsNoTracking().Where(p => p.DeletedAt == null).Select(p => p.Id).ToListAsync());
            if (await providers.GetAsync(LlmProviders.ENVIRONMENT_ID, CancellationToken.None) is not null)
            {
                known.Add(LlmProviders.ENVIRONMENT_ID);
            }
        }

        return [.. offers.Where(o => o.IsCloud ? o.ProviderId is { } id && known.Contains(id) : SpeechModelCatalog.Find(o.ModelId) is not null)];
    }
}
