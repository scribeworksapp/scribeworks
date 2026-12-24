namespace ScribeWorks.AppCompat.Spec;

public interface IPhoneSpec
{
    // The phone's OpenAPI document (K2): the same bytes on every run.
    Task<string> GenerateAsync(CancellationToken ct);
}
