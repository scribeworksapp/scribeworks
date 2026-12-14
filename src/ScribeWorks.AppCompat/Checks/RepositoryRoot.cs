namespace ScribeWorks.AppCompat.Checks;

public static class RepositoryRoot
{
    private const string MARKER = "src/ScribeWorks.slnx";

    // The checks run from the repository root; a start folder inside it works too.
    public static string? Find(string start)
    {
        for (var folder = new DirectoryInfo(start); folder != null; folder = folder.Parent)
        {
            if (File.Exists(Path.Combine(folder.FullName, MARKER)))
            {
                return folder.FullName;
            }
        }

        return null;
    }
}
