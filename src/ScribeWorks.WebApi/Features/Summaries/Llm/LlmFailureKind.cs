namespace ScribeWorks.WebApi.Features.Summaries.Llm;

public enum LlmFailureKind
{
    // The endpoint can't be reached (DNS, refused, TLS).
    Unreachable,
    // No answer inside the client's timeout.
    TimedOut,
    // 401 or 403: the key was turned down.
    Unauthorized,
    // 404 for the model, or a model list without it.
    ModelNotFound,
    // 402: the account has no credit.
    NoCredit,
    RateLimited,
    // The request was too long for the model's window.
    ContextTooLong,
    // 5xx from the provider.
    ServerError,
    // An answer that isn't an OpenAI chat completion or model list.
    BadResponse,
}
