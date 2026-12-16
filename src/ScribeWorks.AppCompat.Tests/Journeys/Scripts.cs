namespace ScribeWorks.AppCompat.Tests.Journeys;

// Small journey files for the tests: Node scripts that print a report on their last line, as K5 says.
public static class Scripts
{
    public static string Passing(string app = "0.0.1") => Report(app, "[{ name: 'sign in', ok: true, detail: null, calls: [] }]");

    public static string Failing(string step, string detail) =>
        Report("0.0.1", $"[{{ name: '{step}', ok: false, detail: '{detail}', calls: [{{ method: 'POST', path: '/api/x', status: 400 }}] }}]");

    // Passes, noting in its detail whether the runner asked for the older-server check.
    public static string OlderAware() =>
        Report("0.0.1", "[{ name: 'upload', ok: true, detail: process.env.SCRIBEWORKS_JOURNEY_OLDER === '1' ? 'older server' : null, calls: [] }]");

    public static string WithProtocol(int protocol) => $"console.log(JSON.stringify({{ protocol: {protocol}, app: '9', steps: [] }}));";

    // A failed step and an exit code of 2: the highest wins.
    public static string FailingWithExit2() =>
        "console.log(JSON.stringify({ protocol: 1, app: '0', steps: [{ name: 'upload audio', ok: false, detail: 'x', calls: [] }] }));\nprocess.exit(2);";

    // Exits 1 and reports every step as passed.
    public static string ExitingOneWithoutAFailedStep() =>
        "console.log(JSON.stringify({ protocol: 1, app: '0', steps: [{ name: 'sign in', ok: true, detail: null, calls: [] }] }));\nprocess.exit(1);";

    public const string SILENT = "process.exit(0);";

    public const string HANGING = "setTimeout(() => {}, 60000);";

    private static string Report(string app, string steps) =>
        "import { appendFileSync } from 'node:fs';\n" +
        "import { fileURLToPath } from 'node:url';\n" +
        "appendFileSync(fileURLToPath(import.meta.url) + '.ran', 'x\\n');\n" +
        $"console.log(JSON.stringify({{ protocol: 1, app: '{app}', steps: {steps} }}));\n" +
        "process.exit(" + (steps.Contains("ok: false") ? "1" : "0") + ");";
}
