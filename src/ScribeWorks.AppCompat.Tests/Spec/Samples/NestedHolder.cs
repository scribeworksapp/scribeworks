namespace ScribeWorks.AppCompat.Tests.Spec.Samples;

// NestedInner is reached only as a property of this record, never as a body or reply of its own.
public record NestedHolder(NestedInner Inner);
