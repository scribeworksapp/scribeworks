namespace ScribeWorks.AppCompat.Api;

// One change OasDelta reports as breaking. Text is OasDelta's own, and is what the accepted-breaks file matches on.
public sealed record ApiBreak(string Method, string Path, string Text, string Id)
{
    public string Operation => $"{Method} {Path}";

    // The exact line OasDelta's --err-ignore file takes.
    public string AcceptedLine => $"{Method} {Path} {Text}";
}
