using System.Reflection;

namespace ScribeWorks.WebApi.Features.Cleanup.Text;

// Is a vocabulary form made only of everyday English words? Used for the "common word" warning, because a heard-as form
// such as "in" or "the cat" would rewrite ordinary speech. The list is the embedded common-words.txt.
public static class CommonWords
{
    private const string RESOURCE = "ScribeWorks.WebApi.Features.Cleanup.Text.common-words.txt";

    private static readonly Lazy<HashSet<string>> _words = new(Load);

    // True when the form has at least one word and every word is common. Case is ignored; any word with a digit or
    // outside English (Thai, an unusual name, "kubernetes") makes it false.
    public static bool Contains(string form)
    {
        var words = WordsOf(form);
        return words.Count > 0 && words.All(_words.Value.Contains);
    }

    private static List<string> WordsOf(string form)
    {
        var words = new List<string>();
        var current = new System.Text.StringBuilder();
        foreach (var c in form.Normalize())
        {
            if (char.IsLetter(c) || char.IsDigit(c))
            {
                current.Append(char.ToLowerInvariant(c));
            }
            else if (c is '\'' or '’')
            {
                continue;
            }
            else
            {
                Flush(words, current);
            }
        }
        Flush(words, current);
        return words;
    }

    private static void Flush(List<string> words, System.Text.StringBuilder current)
    {
        if (current.Length > 0)
        {
            words.Add(current.ToString());
            current.Clear();
        }
    }

    private static HashSet<string> Load()
    {
        using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(RESOURCE)
            ?? throw new InvalidOperationException($"Embedded resource {RESOURCE} is missing.");
        using var reader = new StreamReader(stream);
        var words = new HashSet<string>(StringComparer.Ordinal);
        while (reader.ReadLine() is { } line)
        {
            var word = line.Trim();
            if (word.Length > 0 && word[0] != '#')
            {
                words.Add(word.Replace("'", ""));
            }
        }
        return words;
    }
}
