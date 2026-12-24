using System.Text;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Features.Tags;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Summaries.Engine;

// Builds the messages for each kind of request. Only the title, the language, segment times and segment text go in (D11),
// plus the owner's tags (name and description) in the request that writes the finished summary (SCR-1605 C5).
public static class PromptBuilder
{
    public static string LanguagePhrase(string? language)
    {
        var trimmed = (language ?? "").Trim();
        var cut = trimmed.IndexOfAny(['-', '_']);
        var code = cut < 0 ? trimmed : trimmed[..cut];
        if (code.Length == 0)
        {
            return "the transcript's language";
        }

        return LanguageNames.TryGetName(code, out var name) ? name : "the transcript's language";
    }

    // One part that is the whole transcript: the final summary in the template's sections.
    public static IReadOnlyList<LlmMessage> Summary(TemplateSpec template, TranscriptInput transcript, TranscriptPart part)
        => [new(LlmRole.System, SummarySystem(template, transcript, notesOnly: false)), new(LlmRole.User, TranscriptUser(transcript, part, 1))];

    // One part of several: notes in the same shape, to be combined later.
    public static IReadOnlyList<LlmMessage> PartNotes(TemplateSpec template, TranscriptInput transcript, TranscriptPart part, int total)
        => [new(LlmRole.System, SummarySystem(template, transcript, notesOnly: true)), new(LlmRole.User, TranscriptUser(transcript, part, total))];

    // Merges notes (of parts, or of an earlier round) into one. final = the finished summary; otherwise notes for another round.
    public static IReadOnlyList<LlmMessage> Combine(TemplateSpec template, TranscriptInput transcript, IReadOnlyList<string> notes, bool final)
    {
        var system = new StringBuilder();
        system.Append("You merge notes taken from consecutive parts of one recording into ")
            .Append(final ? "one finished summary" : "shorter combined notes").Append(".\n");
        system.Append("Drop repeats (neighbouring parts overlap by one line), keep the order of events, and keep every time that is in the notes: each bullet you write keeps the [mm:ss] time of the bullet it comes from, copied exactly. When you merge two bullets, keep the earlier time. Never drop a time.\n\n");
        AppendSections(system, template);
        AppendRules(system, transcript, askTitle: final);
        var user = new StringBuilder();
        user.Append("Title: ").Append(transcript.Title).Append("\n\n");
        for (var i = 0; i < notes.Count; i++)
        {
            user.Append("Notes ").Append(i + 1).Append(" of ").Append(notes.Count).Append(":\n").Append(notes[i].Trim()).Append("\n\n");
        }

        return [new(LlmRole.System, system.ToString()), new(LlmRole.User, user.ToString())];
    }

    private static string SummarySystem(TemplateSpec template, TranscriptInput transcript, bool notesOnly)
    {
        var system = new StringBuilder();
        system.Append(notesOnly
            ? "You take notes on one part of a longer recording's transcript. Cover only what is in this part.\n\n"
            : "You summarise a recording from its transcript.\n\n");
        AppendSections(system, template);
        if (template.Instructions.Trim().Length > 0)
        {
            system.Append("Further instructions:\n").Append(template.Instructions.Trim()).Append("\n\n");
        }

        AppendRules(system, transcript, askTitle: !notesOnly);
        return system.ToString();
    }

    private static void AppendSections(StringBuilder system, TemplateSpec template)
    {
        system.Append("Write these sections, in this order, each as a Markdown heading:\n");
        foreach (var section in template.Sections)
        {
            system.Append("## ").Append(section.Heading).Append('\n');
            if (section.Instruction.Trim().Length > 0)
            {
                system.Append(section.Instruction.Trim()).Append('\n');
            }
        }

        system.Append('\n');
    }

    // The offered tags as the request shows them: "Tags:" and one "name: description" line each. Empty when there are none.
    // The engine takes its size off the model's window before it splits the transcript.
    public static string TagsBlock(IReadOnlyList<TagOption>? tags)
    {
        if (tags == null || tags.Count == 0)
        {
            return "";
        }

        var block = new StringBuilder("Tags:\n");
        foreach (var tag in tags)
        {
            block.Append(tag.Name).Append(": ").Append(tag.Description).Append('\n');
        }

        return block.ToString();
    }

    private static void AppendRules(StringBuilder system, TranscriptInput transcript, bool askTitle)
    {
        var askTags = askTitle && transcript.Tags is { Count: > 0 };
        system.Append("Format rules:\n");
        if (askTitle)
        {
            system.Append("- The first line is \"Title: <a short title that says what the recording is about, at most ").Append(SuggestedTitleParser.MAX_LENGTH)
                .Append(" characters, in the transcript's language>\", before the first heading. It is not a section. Name the subject, not the device, the date or the time.\n");
        }

        if (askTags)
        {
            system.Append("- The second line is \"Tags: <names from the list of tags below that fit the recording, at most ").Append(SuggestedTagsParser.MAX_TAGS)
                .Append(", separated by commas, each copied exactly>\". Write \"Tags: none\" if nothing fits. Never translate or change a name, and never make one up.\n");
        }

        system.Append("- Use only the headings above. Under the first heading write a short paragraph; under the others write bullets.\n");
        system.Append("- Write every bullet in your own words, shorter than the transcript lines it covers. Never copy a transcript line.\n");
        system.Append("- Every bullet in every section (Key points and Decisions too, not only the last section) ends with a time in square brackets, like \"- <the point, in your own words> [04:35]\" (or [1:04:35] past an hour). The time is the start time of the line it came from, copied from the times given. Never invent a time, and never leave one out.\n");
        system.Append("- Only under a heading called Action items: write \"- **Owner:** text [mm:ss]\" when someone was named as the owner, otherwise \"- **No owner said:** text [mm:ss]\". Every other section has plain bullets, with no owner.\n");
        if (transcript.Segments.Any(s => s.Speaker != null))
        {
            system.Append("- Each transcript line starts with the speaker's name, like \"[04:35] Joel: text\". For an action item, the owner is the speaker who took it on, written exactly as that speaker's name appears in the transcript. If no speaker took it on, use \"No owner said\".\n");
        }

        system.Append("- Say only what the transcript says, and don't repeat a point under two headings. Don't add dates, days or reasons that weren't said.\n");
        system.Append("- Write in ").Append(LanguagePhrase(transcript.Language)).Append(": every word of the summary, every bullet included, with the headings' wording the only exception. Reply with the Markdown only.\n");
        if (askTags)
        {
            system.Append('\n').Append(TagsBlock(transcript.Tags));
        }
    }

    private static string TranscriptUser(TranscriptInput transcript, TranscriptPart part, int total)
    {
        var user = new StringBuilder();
        user.Append("Title: ").Append(transcript.Title).Append('\n');
        if (total > 1)
        {
            user.Append("Part ").Append(part.Index + 1).Append(" of ").Append(total).Append('\n');
        }

        user.Append(transcript.Segments.Any(s => s.Speaker != null)
            ? "\nTranscript, one \"[time] Name: text\" line per segment:\n"
            : "\nTranscript, one \"[time] text\" line per segment:\n").Append(part.Text);
        user.Append("\n\nNow write it in ").Append(LanguagePhrase(transcript.Language)).Append(": own words, and a [time] at the end of every bullet.");
        return user.ToString();
    }
}
