namespace ScribeWorks.AppCompat.Checks;

// The highest result of the checks that ran is the exit code.
public enum CheckResult
{
    Passed = 0,
    Failed = 1,
    CouldNotRun = 2,
}
