namespace ScribeWorks.WebApi.Infrastructure;

// A property the server's own rules refuse a request without, though the type is nullable so the framework's binder lets it through
// (the rules then answer their own 400). The document lists it as required. Not a validation attribute: it changes no request or reply.
[AttributeUsage(AttributeTargets.Parameter)]
public sealed class PhoneRequiredAttribute : Attribute
{
}
