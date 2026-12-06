using System.Text;

namespace ScribeWorks.WebApi.Features.Vocabulary;

// RFC 4180 reading and writing for the vocabulary file. A record's line number counts the file's lines, the first being 1, and
// is the line the record starts on. A malformed record comes back with Problem set and is skipped to the end of its line, so
// one bad row never hides the rest.
public static class VocabularyCsv
{
    public sealed record Record(int Line, IReadOnlyList<string> Fields, string? Problem);

    public static IReadOnlyList<Record> Parse(string text)
    {
        var records = new List<Record>();
        var source = text.TrimStart('﻿');
        var fields = new List<string>();
        var field = new StringBuilder();
        var line = 1;
        var startLine = 1;
        var quoted = false;
        var afterQuote = false;
        string? problem = null;
        var any = false;

        void EndRecord()
        {
            fields.Add(field.ToString());
            field.Clear();
            if (any || fields.Count > 1 || fields[0].Length > 0)
            {
                records.Add(new Record(startLine, fields.ToList(), problem));
            }
            fields.Clear();
            problem = null;
            any = false;
            afterQuote = false;
            startLine = line;
        }

        var i = 0;
        while (i < source.Length)
        {
            var c = source[i++];
            if (quoted)
            {
                if (c == '"' && i < source.Length && source[i] == '"')
                {
                    field.Append('"');
                    i++;
                }
                else if (c == '"')
                {
                    quoted = false;
                    afterQuote = true;
                }
                else
                {
                    field.Append(c);
                    line += c == '\n' ? 1 : 0;
                }
                continue;
            }

            if (c is '\r' or '\n')
            {
                if (c == '\r' && i < source.Length && source[i] == '\n')
                {
                    i++;
                }
                line++;
                EndRecord();
                continue;
            }
            if (problem != null)
            {
                continue;
            }
            if (c == ',')
            {
                fields.Add(field.ToString());
                field.Clear();
                afterQuote = false;
                any = true;
            }
            else if (c == '"' && field.Length == 0 && !afterQuote)
            {
                quoted = true;
                any = true;
            }
            else if (c == '"' || afterQuote)
            {
                problem = "bad quoting";
            }
            else
            {
                field.Append(c);
            }
        }

        if (quoted)
        {
            problem = "bad quoting";
        }
        EndRecord();
        return records;
    }

    public static string Write(IEnumerable<IReadOnlyList<string>> rows)
    {
        var builder = new StringBuilder();
        foreach (var row in rows)
        {
            builder.AppendJoin(',', row.Select(Escape)).Append('\n');
        }
        return builder.ToString();
    }

    private static string Escape(string field) =>
        field.IndexOfAny([',', '"', '\n', '\r']) >= 0 ? $"\"{field.Replace("\"", "\"\"")}\"" : field;
}
