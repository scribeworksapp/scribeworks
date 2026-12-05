using ScribeWorks.WebApi.Features.Summaries.Engine;

namespace ScribeWorks.WebApi.Features.Summaries.Templates;

// The six built-in templates (D17): the text of W14, with the sections' one-line instructions and the free instructions
// written out. ScribeWorks adds the output format, the times and the language (D20), so none of this says how to format.
// General is the fallback and is not in Detect.
public static class BuiltInTemplates
{
    public const string MEETING = "meeting";

    public const string INTERVIEW = "interview";

    public const string LECTURE = "lecture";

    public const string ONE_ON_ONE = "one-on-one";

    public const string VOICE_NOTE = "voice-note";

    public const string GENERAL = "general";

    public static IReadOnlyList<BuiltInTemplate> All { get; } =
    [
        new(
            MEETING,
            "Meeting",
            1,
            "Several people discussing work: syncs, planning, project calls",
            true,
            "You are summarising a work meeting. Say what was decided and who is doing what. Don't invent owners, dates or numbers that weren't said.",
            [
                new("Overview", "Two or three sentences: what the meeting was about and what came out of it."),
                new("Key points", "The main things discussed, one bullet each."),
                new("Decisions", "What the group agreed, one bullet each. Leave empty if nothing was decided."),
                new("Action items", "Each task with its owner when someone was named, otherwise say no owner said."),
            ]),
        new(
            INTERVIEW,
            "Interview",
            1,
            "One side asks questions, the other answers: hiring, research, podcasts",
            true,
            "You are summarising an interview. Keep who said what clear, and keep the interviewee's own words where they matter. Don't add opinions.",
            [
                new("Overview", "Two or three sentences: who was interviewed, about what, and the main takeaway."),
                new("Topics", "The subjects covered, in the order they came up."),
                new("Notable answers", "The answers worth remembering, with the question they answered."),
                new("Follow-ups", "Anything promised or left to follow up, with an owner when someone was named."),
            ]),
        new(
            LECTURE,
            "Lecture",
            1,
            "One person teaching or presenting, with few interruptions",
            true,
            "You are summarising a lecture or talk for someone who wants to revise from it. Explain ideas plainly and keep the speaker's order.",
            [
                new("Overview", "Two or three sentences: the subject and what the speaker wanted people to take away."),
                new("Main ideas", "The central ideas, one bullet each, with the point where each was introduced."),
                new("Terms", "New terms and what the speaker said they mean."),
                new("Questions to review", "Questions a student could ask themselves to check they understood."),
            ]),
        new(
            ONE_ON_ONE,
            "1:1",
            1,
            "Two people: a manager and a report, coaching, mentoring",
            true,
            "You are summarising a one-to-one conversation between two people. Keep it private in tone and factual. Don't judge or diagnose.",
            [
                new("Overview", "Two or three sentences: what the conversation was about and how it ended."),
                new("Topics", "The subjects raised and what each person said about them."),
                new("Decisions", "What the two of them agreed, one bullet each."),
                new("Action items", "Each task with its owner when someone was named, otherwise say no owner said."),
                new("Next time", "What they want to pick up at the next conversation."),
            ]),
        new(
            VOICE_NOTE,
            "Voice note",
            1,
            "One person talking to themselves: ideas, reminders, dictation",
            true,
            "You are summarising a note someone recorded for themselves. Write in the third person and keep every idea and reminder, however small.",
            [
                new("Summary", "A short paragraph with what the note says."),
                new("To-dos", "Anything the speaker said they need to do, one bullet each."),
            ]),
        new(
            GENERAL,
            "General",
            1,
            "When nothing else fits",
            false,
            "You are summarising a recording whose kind isn't known. Stick to what was said and don't guess at who the speakers were.",
            [
                new("Overview", "Two or three sentences: what the recording is about."),
                new("Key points", "The main things said, one bullet each."),
                new("Action items", "Anything someone said they'd do, with an owner when someone was named."),
            ]),
    ];
}
