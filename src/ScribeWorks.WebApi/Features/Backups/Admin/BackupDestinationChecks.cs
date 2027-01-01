using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Backups.Settings;
using ScribeWorks.WebApi.Infrastructure;
using ShipLean.Backups;
using ShipLean.Backups.Rules;

namespace ScribeWorks.WebApi.Features.Backups.Admin;

// Turns typed destination fields into the destination to save or test: the package's rules, then the audio's own place (D6),
// then the saved secret key when none was typed.
[RegisterPerRequest]
public sealed class BackupDestinationChecks(BackupAudioLocation audio)
{
    public const string FOLDER_OVERLAP = "Choose a folder outside the one that holds your audio.";

    public const string PREFIX_OVERLAP = "Choose a folder in the bucket that is separate from your audio.";

    public const string SECRET_MISSING = "Enter the secret key.";

    public const string SECRET_AGAIN = "Enter the secret key again.";

    private const int MAX_LINKS = 40;

    public BackupDestinationConfig Check(BackupDestinationInput input, SavedBackupSettings? saved)
    {
        var destination = BackupRuleResults.Accepted(BackupSettingsRules.Destination(Typed(input)));
        if (destination.S3 is not { } s3)
        {
            RefuseAudioFolder(destination.Folder!.Path);
            return destination;
        }

        RefuseAudioPrefix(s3);
        return destination with { S3 = WithSecretKey(s3, saved) };
    }

    private static BackupDestinationConfig Typed(BackupDestinationInput input)
    {
        var provider = input.Provider ?? "";
        return provider == BackupDestinationConfig.FolderProvider
            ? new BackupDestinationConfig(provider, null, new FolderDestinationConfig(input.FolderPath ?? ""))
            : new BackupDestinationConfig(
                provider,
                new S3DestinationConfig(
                    input.Region ?? "", input.EndpointUrl, input.Bucket ?? "", input.Prefix ?? "", input.ForcePathStyle,
                    input.AccessKeyId, input.SecretKey));
    }

    // A saved secret key goes only to the key ID and the server it was saved for.
    private static S3DestinationConfig WithSecretKey(S3DestinationConfig s3, SavedBackupSettings? saved)
    {
        if (s3.AccessKeyId == null)
        {
            return s3 with { SecretKey = null };
        }
        if (s3.SecretKey != null)
        {
            return s3;
        }
        var reusable = saved != null
            && saved.Row.AccessKeyId == s3.AccessKeyId
            && saved.Row.EndpointUrl == s3.EndpointUrl
            && saved.SecretKey != null;
        if (reusable)
        {
            return s3 with { SecretKey = saved!.SecretKey };
        }
        var message = saved?.Row.SealedSecretKey == null ? SECRET_MISSING : SECRET_AGAIN;
        throw new BadRequestException(message, BackupSettingsRules.SecretKeyField);
    }

    private void RefuseAudioFolder(string folder)
    {
        if (audio.S3 != null)
        {
            return;
        }
        // As written, and again with symbolic links followed: either way in is an overlap.
        if (Overlap(Path.GetFullPath(folder), Path.GetFullPath(audio.Folder))
            || Overlap(Resolved(folder), Resolved(audio.Folder)))
        {
            throw new BadRequestException(FOLDER_OVERLAP, BackupSettingsRules.FolderPathField);
        }
    }

    // Plain text, because the audio's prefix goes in front of every key as given and may lack a slash.
    private void RefuseAudioPrefix(S3DestinationConfig s3)
    {
        if (!audio.SharesBucket(s3.Bucket, s3.EndpointUrl))
        {
            return;
        }
        var recordings = audio.S3!.Prefix;
        var overlaps = s3.Prefix.Length == 0
            || $"{recordings}/".StartsWith(s3.Prefix, StringComparison.Ordinal)
            || s3.Prefix.StartsWith($"{recordings}voice-keys/", StringComparison.Ordinal)
            || s3.Prefix.StartsWith($"{recordings}models/", StringComparison.Ordinal);
        if (overlaps)
        {
            throw new BadRequestException(PREFIX_OVERLAP, BackupSettingsRules.PrefixField);
        }
    }

    // One folder inside the other, or the same folder.
    private static bool Overlap(string backups, string recordings)
    {
        var first = WithSeparator(backups);
        var second = WithSeparator(recordings);
        return first.StartsWith(second, StringComparison.Ordinal) || second.StartsWith(first, StringComparison.Ordinal);
    }

    // The full path with the links of the folders that exist followed. A part that doesn't exist yet stays as written, and so
    // does the whole path when its links don't come to an end.
    private static string Resolved(string folder)
    {
        var full = Path.TrimEndingDirectorySeparator(Path.GetFullPath(folder));
        var links = MAX_LINKS;
        return Followed(full, ref links) ?? full;
    }

    // Null when more links were met than the budget allows, which all the recursion shares.
    private static string? Followed(string full, ref int links)
    {
        if (Path.GetDirectoryName(full) is not { } parent)
        {
            return full;
        }
        if (Followed(parent, ref links) is not { } followed)
        {
            return null;
        }
        var here = Path.Combine(followed, Path.GetFileName(full));
        if (!Directory.Exists(here) || new DirectoryInfo(here).ResolveLinkTarget(returnFinalTarget: true) is not { } target)
        {
            return here;
        }
        return --links < 0 ? null : Followed(Path.TrimEndingDirectorySeparator(target.FullName), ref links);
    }

    private static string WithSeparator(string folder) =>
        Path.TrimEndingDirectorySeparator(folder) + Path.DirectorySeparatorChar;
}
