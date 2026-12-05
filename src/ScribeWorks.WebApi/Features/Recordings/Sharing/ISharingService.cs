using ScribeWorks.WebApi.Features.Recordings.Sharing.Contracts;

namespace ScribeWorks.WebApi.Features.Recordings.Sharing;

// The owner's side of sharing a recording (C5). Every method is owner only: anyone else, and a deleted recording, is 404 not_found.
// origin is the request's own scheme and host; the recording's link uses SCRIBEWORKS_PUBLIC_URL when set, else this.
public interface ISharingService
{
    Task<SharingView> GetAsync(Guid recordingId, string origin);

    // 400 invalid_person for yourself, an unknown id or a person who isn't Approved.
    Task<SharingView> AddPeopleAsync(Guid recordingId, IReadOnlyList<Guid> userIds, string origin);

    Task<SharingView> RemovePersonAsync(Guid recordingId, Guid userId, string origin);

    // "people" or "server"; "public" is 400 public_links_off.
    Task<SharingView> SetLinkScopeAsync(Guid recordingId, string scope, string origin);

    // "Stop sharing": every share revoked and the scope back to people.
    Task<SharingView> StopAsync(Guid recordingId, string origin);
}
