using System.Globalization;
using System.Text.RegularExpressions;

namespace ScribeWorks.WebApi.Features.VoiceProfiles;

/// <summary>
/// The line format of consent-record.txt: eight tab-separated fields (a line of seven, from before shared matching, is read as having no places), a null field empty, and a tab or line break inside a field
/// written as one space. The only writer and reader of that format.
/// </summary>
public static partial class ConsentRecordLine
{
    public const string Header = "at\tversion\thash\tsignedName\tlocale\tclient\tpolicyUrl\tlivesOutside";

    private const string TIME_FORMAT = "yyyy-MM-dd'T'HH:mm:ss'Z'";
    private const int FIELDS = 8;
    private const int OLD_FIELDS = 7;

    public static string Format(ConsentRecordRow row) => string.Join(
        '\t',
        row.At.UtcDateTime.ToString(TIME_FORMAT, CultureInfo.InvariantCulture),
        Clean(row.ConsentVersion),
        Clean(row.ConsentHash),
        Clean(row.SignedName),
        Clean(row.Locale),
        Clean(row.Client),
        Clean(row.PolicyUrl),
        Clean(row.LivesOutside));

    public static ConsentRecordRow Parse(string line)
    {
        var fields = line.Split('\t');
        if (fields.Length != FIELDS && fields.Length != OLD_FIELDS)
        {
            throw new FormatException($"A consent record line has {FIELDS} fields, or {OLD_FIELDS} in an older record, this one has {fields.Length}.");
        }

        var at = DateTimeOffset.ParseExact(
            fields[0], TIME_FORMAT, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal);
        return new ConsentRecordRow(at, fields[1], fields[2], fields[3], NullIfEmpty(fields[4]), fields[5], NullIfEmpty(fields[6]), fields.Length == FIELDS ? NullIfEmpty(fields[7]) : null);
    }

    private static string Clean(string? value) => value == null ? "" : Breaks().Replace(value, " ");

    private static string? NullIfEmpty(string value) => value.Length == 0 ? null : value;

    [GeneratedRegex(@"[\t\r\n]+")]
    private static partial Regex Breaks();
}
