using System.Globalization;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Notes;

// What the browser gets: the date is already a display string, because the SPA
// never builds Date objects (.claude/skills/no-browser-datetime).
public record NoteViewModel(int Id, string Text, string Created) : IHasId
{
    public static NoteViewModel FromEntity(Note note) =>
        new(note.Id, note.Text, note.CreatedAt.ToString("yyyy-MM-dd HH:mm 'UTC'", CultureInfo.InvariantCulture));
}
