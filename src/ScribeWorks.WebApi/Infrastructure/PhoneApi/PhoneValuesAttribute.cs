namespace ScribeWorks.WebApi.Infrastructure;

// The closed set of a string the phone reads or sends. Only the strings: on a nullable parameter the document also allows null.
// Not a validation attribute: it changes no reply.
[AttributeUsage(AttributeTargets.Parameter)]
public sealed class PhoneValuesAttribute(params string[] values) : Attribute
{
    public IReadOnlyList<string> Values { get; } = values;
}
