using System.ComponentModel.DataAnnotations;
using System.Globalization;
using System.Reflection;
using System.Text.Json.Nodes;
using Microsoft.OpenApi;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.AppCompat.Spec;

public static class ParameterLimits
{
    // Does the server answer an error when this property is missing? A reference type that isn't nullable and has no default is
    // refused by MVC; a number or a nullable type is not, unless it says [Required] or is JSON-required or marked [PhoneRequired].
    public static bool IsRefused(ParameterInfo parameter, bool jsonRequired)
    {
        if (jsonRequired || parameter.IsDefined(typeof(RequiredAttribute)) || parameter.IsDefined(typeof(PhoneRequiredAttribute)))
        {
            return true;
        }

        return !parameter.HasDefaultValue
            && !parameter.ParameterType.IsValueType
            && new NullabilityInfoContext().Create(parameter).WriteState == NullabilityState.NotNull;
    }

    public static void Apply(ParameterInfo parameter, OpenApiSchema schema)
    {
        foreach (var attribute in parameter.GetCustomAttributes())
        {
            switch (attribute)
            {
                case StringLengthAttribute length:
                    schema.MaxLength = length.MaximumLength;
                    if (length.MinimumLength > 0)
                    {
                        schema.MinLength = length.MinimumLength;
                    }

                    break;
                case MaxLengthAttribute max when schema.Items != null:
                    schema.MaxItems = max.Length;
                    break;
                case MaxLengthAttribute max:
                    schema.MaxLength = max.Length;
                    break;
                case RangeAttribute range:
                    schema.Minimum = Convert.ToString(range.Minimum, CultureInfo.InvariantCulture);
                    schema.Maximum = Convert.ToString(range.Maximum, CultureInfo.InvariantCulture);
                    break;
                case RegularExpressionAttribute pattern:
                    schema.Pattern = pattern.Pattern;
                    break;
                case AllowedValuesAttribute allowed:
                    schema.Enum = allowed.Values.Select(Value).ToList();
                    break;
                case PhoneValuesAttribute phone:
                    // On a list the values are the list's items; the list itself isn't a string.
                    var target = schema.Items as OpenApiSchema ?? schema;
                    target.Enum = phone.Values.Select(v => (JsonNode)JsonValue.Create(v)).Concat(schema.Items == null && IsNullable(parameter) ? [JsonNullSentinel.JsonNull] : []).ToList();
                    break;
            }
        }
    }

    private static JsonNode Value(object? value)
        => value == null ? JsonNullSentinel.JsonNull : JsonValue.Create(Convert.ToString(value, CultureInfo.InvariantCulture))!;

    private static bool IsNullable(ParameterInfo parameter)
        => Nullable.GetUnderlyingType(parameter.ParameterType) != null
            || new NullabilityInfoContext().Create(parameter).WriteState == NullabilityState.Nullable;
}
