namespace ScribeWorks.AppCompat.Checks;

public sealed record CheckOptions(string RepositoryRoot, bool CheckOnly = false, Uri? Server = null, bool OldServers = false);
