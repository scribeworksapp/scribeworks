namespace ScribeWorks.WebApi.Features.Recordings.Sharing.Contracts;

/// <summary>The sharing view of a recording (C5). LinkScope is "people" or "server"; PublicLinksEnabled is false in this release (D5).</summary>
public record SharingView(string LinkScope, bool PublicLinksEnabled, string Url, IReadOnlyList<SharedPersonView> People);
