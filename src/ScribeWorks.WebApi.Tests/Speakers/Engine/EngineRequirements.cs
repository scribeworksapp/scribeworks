using System.Diagnostics;
using ScribeWorks.WebApi.Features.Speakers.Engine;

namespace ScribeWorks.WebApi.Tests.Speakers.Engine;

// What the engine tests need on the machine: ffmpeg on the PATH and the two model files. Locally a missing one marks the test
// Ignored with the reason. CI sets SCRIBEWORKS_REQUIRE_ENGINE=1, which turns a missing one into a failure, so CI can never
// pass by skipping.
public static class EngineRequirements
{
    public const string REQUIRE_SETTING = "SCRIBEWORKS_REQUIRE_ENGINE";

    public static void RequireFfmpeg()
    {
        if (!FfmpegRuns())
        {
            Unmet("ffmpeg is not on the PATH. Install it (for example `apt install ffmpeg`).");
        }
    }

    public static void RequireModels(string folder)
    {
        var missing = new[] { SpeakerModels.SEGMENTATION_FILE, SpeakerModels.EMBEDDING_FILE }
            .Where(file => !File.Exists(Path.Combine(folder, file)))
            .ToArray();
        if (missing.Length > 0)
        {
            Unmet($"The speaker models {string.Join(", ", missing)} are not in {folder}. Run src/tools/fetch-speaker-models.sh and set "
                  + "SCRIBEWORKS_MODELS_PATH to that folder.");
        }
    }

    private static void Unmet(string reason)
    {
        if (Environment.GetEnvironmentVariable(REQUIRE_SETTING) == "1")
        {
            throw new AssertionException($"{REQUIRE_SETTING}=1 and a requirement is unmet: {reason}");
        }

        Assert.Ignore(reason);
    }

    private static bool FfmpegRuns()
    {
        try
        {
            using var process = Process.Start(new ProcessStartInfo("ffmpeg", "-version")
            {
                RedirectStandardOutput = true,
                RedirectStandardError = true,
            })!;
            process.StandardOutput.ReadToEnd();
            process.WaitForExit();
            return process.ExitCode == 0;
        }
        catch (System.ComponentModel.Win32Exception)
        {
            return false;
        }
    }
}
