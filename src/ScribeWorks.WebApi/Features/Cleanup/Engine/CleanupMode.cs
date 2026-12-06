namespace ScribeWorks.WebApi.Features.Cleanup.Engine;

// How far clean-up may go: Verbatim keeps every word, Light removes fillers and fixes punctuation, Polished also rewrites
// for flow. Light is the default (D1).
public enum CleanupMode
{
    Verbatim,
    Light,
    Polished,
}
