namespace ScribeWorks.WebApi.Tests.Cleanup.RealModel;

/// <summary>
/// The four transcripts the real-model clean-up tests and the vocabulary Measure run on. Written for the test; the heard forms
/// are what a speech model plausibly writes, not captured output. Some heard forms are common words ("grow", "win", "gate").
/// </summary>
public static class CleanupTestSet
{
    private static readonly TermSpec[] MeetingTerms =
    [
        new("Kubernetes", "cooper netties", "kubernetes", "coup bernetes"),
        new("Nguyen", "win", "when"),
        new("Grafana", "graph on a", "gravana"),
        new("Loki", "low key"),
        new("MinIO", "mini oh", "minnie o"),
        new("PostgreSQL", "post gress", "postgres sequel"),
        new("Terraform", "terra form"),
        new("Okonkwo", "oh con quo", "a con co"),
        new("Priya Raman", "pre ya roman"),
        new("OAuth", "oh auth", "o off"),
        new("Helm", "held"),
        new("Argo CD", "ar go c d", "our go cd"),
        new("Prometheus", "pro meetheus"),
        new("Vercel", "versel", "ver cell"),
        new("Dunedin", "done eden"),
        new("Gatekeeper", "gate keeper"),
        new("SLO", "s l o", "slow"),
    ];

    /// <summary>A meeting full of names and jargon: 17 vocabulary terms, several with common-word heard-as forms.</summary>
    public static CleanupTestTranscript Meeting { get; } = CleanupTestTranscript.Build("Platform sync", "en", 14_000, [
        "Okay um let's start, so {Priya Raman|pre ya roman} is joining us from {Dunedin|done eden} this week and {Nguyen|win} is on call.",
        "First item is the {Kubernetes|cooper netties} upgrade, uh {Nguyen|win} says the staging cluster is already on the new version and nothing broke.",
        "We still have the old {Helm|held} charts for the billing service and, you know, they need moving before we touch production.",
        "{Okonkwo|oh con quo} asked whether {Argo CD|ar go c d} can roll the charts out one namespace at a time, and I think yes, it can.",
        "On the logging side {Loki|low key} is eating disk, like really eating it. We are at ninety percent on the volume.",
        "So {Priya Raman|pre ya roman} suggests we move the chunks to {MinIO|mini oh} and keep only two days on local disk.",
        "That also fixes the {Grafana|graph on a} dashboards timing out, because the queries hit {Loki|low key} less often. Um, I hope.",
        "Next the database. {PostgreSQL|post gress} fifteen to seventeen, we agreed to do it in January, and {Okonkwo|oh con quo} owns the plan.",
        "Before that someone needs to check the extensions, uh, the {PostgreSQL|post gress} upgrade fails if one of them is missing.",
        "{Terraform|terra form} state is the other worry. Two people applied at once last week and, well, it was not pretty.",
        "I'd like a lock in the pipeline so {Terraform|terra form} runs queue up, and {Gatekeeper|gate keeper} rules block anything unlabelled.",
        "On sign in, the {OAuth|oh auth} callback broke on the {Vercel|versel} preview sites, because the preview URLs change every time.",
        "{Nguyen|win} will look at a wildcard redirect, but {Priya Raman|pre ya roman} is nervous about that for security reasons.",
        "We need an {SLO|s l o} for the upload API. Ninety nine point five percent of requests under two seconds, that was the draft.",
        "{Prometheus|pro meetheus} alerts should page on burn rate, not on single errors, so we avoid waking {Nguyen|win} for nothing.",
        "Okay so, actions. {Okonkwo|oh con quo} takes the {PostgreSQL|post gress} plan, {Nguyen|win} the {OAuth|oh auth} redirect, me the {SLO|s l o} draft.",
        "And {Priya Raman|pre ya roman} will write up the {MinIO|mini oh} move, with the {Kubernetes|cooper netties} storage class changes. Thanks everyone.",
    ],
    MeetingTerms);

    private static readonly TermSpec[] LectureTerms =
    [
        new("PostgreSQL", "post gress", "postgres sequel"),
        new("MVCC", "m v c c", "m vcc"),
        new("Lamport", "lamp port"),
        new("two-phase commit", "two phase commit", "2 phase commit"),
        new("Serializable", "serialisable", "serial sizeable"),
        new("Kleppmann", "clap man", "kleptman"),
        new("InnoDB", "inno d b", "in a db"),
        new("write-ahead log", "right ahead log", "write a head log"),
    ];

    private static readonly string[] LectureBlock =
    [
        "So today it is all about {MVCC|m v c c}, multi version concurrency control, which is how {PostgreSQL|post gress} lets readers and writers work without blocking each other.",
        "Every row keeps several versions, and a reader sees the version that was current when its snapshot began. That is the whole trick, um, really.",
        "Compare that with {InnoDB|inno d b}, which also uses versions but keeps the old ones in an undo log rather than in the table itself.",
        "Remember the {write-ahead log|right ahead log}: the change is written there first, then to the table, so after a crash we replay it.",
        "At the {Serializable|serialisable} level the database must make the result look as if transactions ran one after another, and that costs you.",
        "{Lamport|lamp port} gave us the clocks that let a distributed system agree on order without agreeing on time, and that matters for what comes next.",
        "When two machines must both commit or both abort you need {two-phase commit|two phase commit}, and its weakness is that the coordinator can fail.",
        "{Kleppmann|clap man} has a very good chapter on this, and I recommend you read it before the exam, uh, not after.",
    ];

    private const string UNSPACED_INTRO_1 = "สวัสดีทุกคนยินดีต้อนรับสู่การบรรยายครั้งที่เก้าเรื่องธุรกรรมในฐานข้อมูลวันนี้เราจะเริ่มจากแนวคิดพื้นฐานก่อน";
    private const string UNSPACED_INTRO_2 = "วันนี้เราจะพูดถึง{PostgreSQL|post gress}และ{MVCC|m v c c}รวมถึงแนวคิดของ{Lamport|lamp port}ด้วยนะครับ";

    /// <summary>
    /// A long lecture: the first segments have no spaces at all (Thai, with terms inside), then enough English to run past one
    /// part at the default window. The eight lines of the block repeat, so the text is repetitive: it tests splitting and
    /// vocabulary, not variety. 8 terms.
    /// </summary>
    public static CleanupTestTranscript Lecture { get; } = CleanupTestTranscript.Build("CS260 Lecture 9", "en", 20_000,
        [
            UNSPACED_INTRO_1,
            UNSPACED_INTRO_2,
            UNSPACED_INTRO_1 + UNSPACED_INTRO_1,
            .. Enumerable.Range(0, 320).Select(i => LectureBlock[i % LectureBlock.Length] + (i >= LectureBlock.Length ? $" Point {i}." : "")),
        ],
        LectureTerms);

    private static readonly TermSpec[] VoiceNoteTerms =
    [
        new("Harbour Street", "harbor street"),
        new("Mrs Adeyemi", "mrs a day many", "missus adeyemi"),
        new("Ballantyne", "ballan time"),
    ];

    /// <summary>A plain voice note, three vocabulary terms.</summary>
    public static CleanupTestTranscript VoiceNote { get; } = CleanupTestTranscript.Build("Plaud · 3 Dec 18:20", "en", 11_000, [
        "Okay, note to self, I'm just leaving the {Harbour Street|harbor street} flat and I want to get this down before I forget.",
        "So, uh, {Mrs Adeyemi|mrs a day many} says the kitchen tap still drips, I need to ring the plumber tomorrow morning.",
        "Second thing, the landlord's insurance renews at the end of the month, ask {Ballantyne|ballan time} for a quote, like two quotes.",
        "And, um, remind me to take the spare key back to {Mrs Adeyemi|missus adeyemi} on Thursday. That's it.",
    ],
    VoiceNoteTerms);

    private static readonly TermSpec[] ThaiTerms =
    [
        new("Kubernetes", "คูเบอร์เนติส"),
        new("Grafana", "กราฟานา"),
        new("MinIO", "มินิโอ"),
        new("คุณสมชาย", "คุณสมชาย"),
    ];

    /// <summary>A Thai transcript with Latin terms and no spaces inside sentences. The last term is already spelt as heard.</summary>
    public static CleanupTestTranscript Thai { get; } = CleanupTestTranscript.Build("ประชุมทีม", "th", 12_000, [
        "เอ่อโอเคเริ่มประชุมกันเลยนะครับวันนี้{คุณสมชาย|คุณสมชาย}จะรายงานเรื่องระบบใหม่",
        "ตอนนี้เราย้ายไปใช้{Kubernetes|คูเบอร์เนติส}แล้วนะครับก็คือมันค่อนข้างเสถียรขึ้นมาก",
        "แล้วก็แดชบอร์ดของ{Grafana|กราฟานา}ยังช้าอยู่นิดหน่อยต้องดูเรื่องการเก็บข้อมูลอีกที",
        "ส่วนไฟล์เสียงทั้งหมดเราจะเก็บไว้ใน{MinIO|มินิโอ}แทนดิสก์เดิมนะครับ",
        "{คุณสมชาย|คุณสมชาย}รับไปทำแผนย้ายข้อมูลภายในสัปดาห์หน้าแล้วเรามาคุยกันใหม่ครับ",
    ],
    ThaiTerms);

    public static IReadOnlyList<CleanupTestTranscript> All { get; } = [Meeting, Lecture, VoiceNote, Thai];
}
