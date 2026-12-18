using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;

namespace ScribeWorks.WebApi.Features.Ai.Providers;

// How many cloud speech models each provider has on offer, from one read: offered, not removed, and tied to a provider.
public static class SpeechOffers
{
    public static async Task<Dictionary<Guid, int>> CountsAsync(AppDbContext db)
    {
        var providerIds = await db.SpeechModelOffers.AsNoTracking()
            .Where(o => o.IsCloud && o.Offered && o.DeletedAt == null && o.ProviderId != null)
            .Select(o => o.ProviderId!.Value)
            .ToListAsync();
        return providerIds.GroupBy(id => id).ToDictionary(g => g.Key, g => g.Count());
    }
}
