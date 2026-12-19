namespace ScribeWorks.WebApi.Features.Transcription.Files;

// A lock file in the models folder, held while one model downloads, so two processes that share the folder (two containers on one
// volume) don't write the same files. The operating system drops the lock when the process dies, so a crash never leaves it held.
internal sealed class ModelFolderLock : IAsyncDisposable
{
    private static readonly TimeSpan RETRY = TimeSpan.FromSeconds(1);

    private readonly FileStream _file;

    private ModelFolderLock(FileStream file) => _file = file;

    public static async Task<ModelFolderLock> AcquireAsync(string path, TimeProvider clock, CancellationToken cancellationToken)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        while (true)
        {
            cancellationToken.ThrowIfCancellationRequested();
            try
            {
                return new ModelFolderLock(new FileStream(path, FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None, 1, FileOptions.None));
            }
            catch (IOException e) when (IsHeld(e))
            {
                // Another process holds it: wait for it to finish, then look at the folder again.
                await Task.Delay(RETRY, clock, cancellationToken);
            }
        }
    }

    // Only "someone has it open" is worth waiting for. A full or read-only disk is an IOException too, and waiting never ends that.
    // The codes are EAGAIN on Linux, the same on macOS, and Windows' sharing and lock violations.
    private static bool IsHeld(IOException e) => e.HResult is 11 or 35 or unchecked((int)0x80070020) or unchecked((int)0x80070021);

    public ValueTask DisposeAsync() => _file.DisposeAsync();
}
