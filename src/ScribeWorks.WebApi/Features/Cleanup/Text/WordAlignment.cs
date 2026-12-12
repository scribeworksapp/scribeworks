namespace ScribeWorks.WebApi.Features.Cleanup.Text;

// How a raw text lines up with its clean text: the start of every raw word and of every clean item (a word, or all the words of
// one vocabulary fix), and the (raw word, clean item) pairs that matched, in order.
public sealed record WordAlignment(IReadOnlyList<int> RawStarts, IReadOnlyList<int> ItemStarts, IReadOnlyList<(int Raw, int Item)> Matches);
