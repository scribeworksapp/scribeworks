namespace ScribeWorks.WebApi.Features.Ai.Contracts;

/// <summary>GET /api/settings/usage.csv (L6): one row per call. The columns are fixed by the <c>ai/usage.csv</c> golden.</summary>
public static class UsageCsv
{
    public const string HEADER = "at,recording_id,task,kind,person,provider,model,where,input_tokens,output_tokens,cost_usd,cost_source,by_fallback,audio_ms";
}
