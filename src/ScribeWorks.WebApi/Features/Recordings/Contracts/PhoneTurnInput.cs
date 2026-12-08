using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.Recordings.Contracts;

/// <summary>One speaker turn the phone found (C5). Speaker is the joined (global) speaker number, 1 to Count (D23).</summary>
public record PhoneTurnInput([property: JsonRequired] int StartMs, [property: JsonRequired] int EndMs, [property: JsonRequired] int Speaker);
