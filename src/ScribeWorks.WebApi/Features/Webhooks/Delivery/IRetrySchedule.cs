namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// When each waiting delivery is next tried (contract H7). Whoever removes a try from the schedule sends it: the pump through
// TakeDueAsync, "Retry now" and "Redeliver" through RemoveAsync.
public interface IRetrySchedule
{
    // Adds a try, or moves it when the delivery is already waiting. A time in the past means due now.
    Task ScheduleAsync(string deliveryId, DateTimeOffset dueAt);

    // Takes out and returns every delivery due at or before now, oldest first. A delivery is returned once.
    Task<IReadOnlyList<string>> TakeDueAsync(DateTimeOffset now);

    // True when the delivery was waiting, and now isn't.
    Task<bool> RemoveAsync(string deliveryId);
}
