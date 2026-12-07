using System.Text.Json;
using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Ai.Contracts;
using ScribeWorks.WebApi.Features.Ai.Settings;

namespace ScribeWorks.WebApi.Features.Ai.Usage;

#pragma warning disable S1135
// TODO: replace with the real report: add up the calls of the month, for the server (admin) or the caller's own recordings
// (member), and write one CSV row per call. Today an admin gets the golden server page and a member the golden "mine" page.
#pragma warning restore S1135
[RegisterPerRequest(For = typeof(IUsageReport))]
public class StubUsageReport(IAiCaller caller) : IUsageReport
{
    private static readonly UsageView ADMIN = JsonSerializer.Deserialize<UsageView>(ADMIN_JSON, JsonSerializerOptions.Web)!;
    private static readonly UsageView MEMBER = JsonSerializer.Deserialize<UsageView>(MEMBER_JSON, JsonSerializerOptions.Web)!;

    public Task<UsageView> GetAsync(string? month) => Task.FromResult(caller.IsAdmin ? ADMIN : MEMBER);

    public Task<string> CsvAsync(string? month) => Task.FromResult(CSV);

    private const string ADMIN_JSON = """
{
  "scope": "server",
  "month": "2026-12",
  "monthLabel": "Dec 2026",
  "months": [
    {
      "month": "2026-10",
      "label": "Oct",
      "costLabel": "$2.10",
      "barPct": 55,
      "selected": false
    },
    {
      "month": "2026-11",
      "label": "Nov",
      "costLabel": "$3.84",
      "barPct": 100,
      "selected": false
    },
    {
      "month": "2026-12",
      "label": "Dec 2026",
      "costLabel": "$1.10",
      "barPct": 29,
      "selected": true
    }
  ],
  "cards": [
    {
      "title": "Cost on the server's keys",
      "value": "$3.84",
      "note": "1 to 5 Dec · OpenRouter reported"
    },
    {
      "title": "Tokens",
      "value": "4.62M",
      "note": "in and out, all providers"
    },
    {
      "title": "Ran locally",
      "value": "57%",
      "note": "of tokens · free"
    },
    {
      "title": "Recordings processed",
      "value": "212",
      "note": "3 used a fallback"
    }
  ],
  "byTask": [
    {
      "label": "Summary",
      "detail": "Haiku 5.5",
      "where": "cloud",
      "tokensLabel": "1.31M",
      "costLabel": "$2.41"
    },
    {
      "label": "Clean-up",
      "detail": "qwen3:14b",
      "where": "local",
      "tokensLabel": "2.64M",
      "costLabel": "free"
    },
    {
      "label": "Tests and regenerates",
      "detail": "Any model",
      "where": "cloud",
      "tokensLabel": "40,000",
      "costLabel": "$0.12"
    }
  ],
  "byPerson": [
    {
      "name": "Joel",
      "recordings": 96,
      "tokensLabel": "2.08M",
      "costLabel": "$1.74"
    },
    {
      "name": "Sam Lee",
      "recordings": 61,
      "tokensLabel": "1.33M",
      "costLabel": "$1.19"
    }
  ],
  "footnote": "Cost is what each provider reported per call. Local models report tokens only. Custom endpoints show cost only if you entered prices."
}
""";

    private const string MEMBER_JSON = """
{
  "scope": "mine",
  "month": "2026-12",
  "monthLabel": "Dec 2026",
  "months": [
    {
      "month": "2026-10",
      "label": "Oct",
      "costLabel": "$2.10",
      "barPct": 55,
      "selected": false
    },
    {
      "month": "2026-11",
      "label": "Nov",
      "costLabel": "$3.84",
      "barPct": 100,
      "selected": false
    },
    {
      "month": "2026-12",
      "label": "Dec 2026",
      "costLabel": "$1.10",
      "barPct": 29,
      "selected": true
    }
  ],
  "cards": [
    {
      "title": "Cost on your recordings",
      "value": "$0.12",
      "note": "1 to 5 Dec · OpenRouter reported"
    },
    {
      "title": "Tokens",
      "value": "412,000",
      "note": "in and out, all providers"
    },
    {
      "title": "Ran locally",
      "value": "60%",
      "note": "of tokens · free"
    },
    {
      "title": "Recordings processed",
      "value": "17",
      "note": "0 used a fallback"
    }
  ],
  "byTask": [
    {
      "label": "Summary",
      "detail": "Haiku 5.5",
      "where": "cloud",
      "tokensLabel": "1.31M",
      "costLabel": "$2.41"
    },
    {
      "label": "Clean-up",
      "detail": "qwen3:14b",
      "where": "local",
      "tokensLabel": "2.64M",
      "costLabel": "free"
    },
    {
      "label": "Tests and regenerates",
      "detail": "Any model",
      "where": "cloud",
      "tokensLabel": "40,000",
      "costLabel": "$0.12"
    }
  ],
  "byPerson": [],
  "footnote": "Cost is what each provider reported per call. Local models report tokens only. Custom endpoints show cost only if you entered prices."
}
""";

    private const string CSV = """
at,recording_id,task,kind,person,provider,model,where,input_tokens,output_tokens,cost_usd,cost_source,by_fallback
2026-12-04T15:44:12Z,0193b2f4-1111-7000-8000-000000000001,summary,run,Joel,OpenRouter,anthropic/claude-haiku-5.5,cloud,14210,812,0.018,reported,false
2026-12-04T15:46:40Z,0193b2f4-1111-7000-8000-000000000001,cleanup,run,Joel,Office GPU,qwen3:14b,local,13950,13402,0,free,false
""";
}
