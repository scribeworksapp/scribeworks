namespace ScribeWorks.WebApi.Tests.Dtos;

public record MeDto(bool SignedIn, string? Name, string? Email, string? PhotoUrl, string? State, bool IsAdmin);
