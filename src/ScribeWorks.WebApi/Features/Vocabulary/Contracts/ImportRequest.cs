namespace ScribeWorks.WebApi.Features.Vocabulary.Contracts;

// POST /api/vocabulary/import/preview and /import (C-V5). Columns write_as,heard_as,note; several forms in one cell joined by |.
public sealed record ImportRequest(string? List, string? Csv);
