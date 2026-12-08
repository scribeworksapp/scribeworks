using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.Recordings.Contracts;

/// <summary>A name the person gave a speaker on the phone (C5). Number is the joined speaker number, 1 to Count.</summary>
public record PhoneSpeakerName([property: JsonRequired] int Number, string Name);
