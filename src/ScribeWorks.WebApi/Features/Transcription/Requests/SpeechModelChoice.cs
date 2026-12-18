using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Features.Transcription.Data;
using ScribeWorks.WebApi.Features.Transcription.Models;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Transcription.Requests;

[RegisterPerRequest(For = typeof(ISpeechModelChoice))]
public class SpeechModelChoice(AppDbContext db) : ISpeechModelChoice
{
    public const string OFF = "server_transcription_off";

    public const string NOT_OFFERED_NOTE = "Your server's default model is used because the one you picked is no longer offered.";

    public const string CLOUD_OFF_NOTE = "Your server's default model is used because cloud speech models are turned off.";

    public async Task<SpeechModelPick> ChooseAsync(string? requested)
    {
        var settings = await db.ServerSettings.AsNoTracking().SingleAsync(s => s.Id == ServerSettings.ROW_ID);
        if (!settings.ServerTranscriptionEnabled)
        {
            throw new ConflictException(OFF);
        }

        var offers = await db.SpeechModelOffers.AsNoTracking().Where(o => o.Offered && o.DeletedAt == null).ToListAsync();
        // A cloud model can't be reached while the admin's cloud switch is off, whatever its row says.
        var usable = offers.Where(o => !o.IsCloud || settings.CloudSpeechAllowed).OrderBy(o => o.AddedAt).ThenBy(o => o.Ref, StringComparer.Ordinal).ToList();
        var fallback = usable.FirstOrDefault(o => o.IsDefault) ?? usable.FirstOrDefault() ?? throw new ConflictException(OFF);
        if (requested == null)
        {
            return new SpeechModelPick(fallback.Ref, null);
        }

        // The ref is read back through K2, so two spellings of one model are the same model.
        var wanted = SpeechModelRef.TryParse(requested, out var parsed) ? parsed.ToString() : requested;
        if (usable.Any(o => o.Ref == wanted))
        {
            return new SpeechModelPick(wanted, null);
        }

        var cloudOff = !settings.CloudSpeechAllowed && offers.Any(o => o.IsCloud && o.Ref == wanted);
        return new SpeechModelPick(fallback.Ref, cloudOff ? CLOUD_OFF_NOTE : NOT_OFFERED_NOTE);
    }
}
