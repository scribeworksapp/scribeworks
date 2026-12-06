namespace ScribeWorks.WebApi.Features.Agents.Search;

// One hit of search_recordings (C4). Match is "title" or "transcript"; Line is null for a title match.
public sealed record SearchHit(SearchRecording Recording, string Match, SearchLine? Line);
