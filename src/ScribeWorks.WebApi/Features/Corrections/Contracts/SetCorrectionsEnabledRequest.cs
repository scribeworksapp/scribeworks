using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.Corrections.Contracts;

/// <summary>PUT /api/admin/corrections/settings (C2): the server switch (D28).</summary>
public record SetCorrectionsEnabledRequest([property: JsonRequired] bool Enabled);
