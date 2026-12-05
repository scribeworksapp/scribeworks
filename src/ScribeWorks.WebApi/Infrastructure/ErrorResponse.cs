using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Infrastructure;

// The body of every error reply. Field names the request field a 400 is about, so a reader shows the message beside that field
// and never parses it; it is left out of the JSON when null, so every reply that has no field looks as it always did.
public record ErrorResponse(string Error, [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Field = null);
