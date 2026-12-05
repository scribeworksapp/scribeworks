namespace ScribeWorks.WebApi.Features.Recordings.Sharing.Contracts;

/// <summary>PUT /api/recordings/{id}/sharing/link (C5). Scope is "people" or "server"; "public" is 400 public_links_off.</summary>
public record SetLinkScopeRequest(string Scope);
