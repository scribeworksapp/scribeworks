namespace ScribeWorks.WebApi.Features.Corrections.Export;

// Lines left out for a reason the person should know about: split_cut, history_inconsistent, no_time_span, audio_missing, audio_unreadable.
public record ExportLeftOut(string Reason, int Lines);
