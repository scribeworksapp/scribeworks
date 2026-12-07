using System.Globalization;
using Agoda.IoC.Core;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Summaries.Engine;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Features.SummarySettings.Contracts;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.SummarySettings;

// Settings › Summaries: the endpoint (environment variables first, D12), the server default for new people, each person's own
// default, and the connection test through the named "llm" client. The key is sealed with data protection and only its last
// four characters ever leave the server.
[RegisterPerRequest(For = typeof(ISummarySettingsService))]
public sealed class SummarySettingsService(
    AppDbContext db,
    ICurrentUser currentUser,
    IConfiguration configuration,
    ILlmSettings llmSettings,
    ILlmClient llm,
    ITemplateCatalog templates,
    IBackfillService backfill,
    IDataProtectionProvider protection,
    TimeProvider clock) : ISummarySettingsService
{
    private const int TEST_TRANSCRIPT_WORDS = 9_000;

    private readonly IDataProtector _protector = protection.CreateProtector(LlmSettings.KEY_PURPOSE);

    public async Task<SummarySettingsView> GetAsync()
    {
        var user = await CurrentUserAsync();
        var setup = await llmSettings.GetAsync(CancellationToken.None);
        var choices = await ChoicesAsync(user.Id);

        var admin = user.IsAdmin ? await AdminPartAsync(setup, choices) : null;
        return new SummarySettingsView(user.IsAdmin, YourDefaultOf(user, setup, choices), await PrivacyAsync(setup), admin);
    }

    public async Task<SummarySettingsView> UpdateAsync(UpdateSummarySettingsRequest request)
    {
        var user = await CurrentUserAsync();
        var baseUrl = request.BaseUrl.Trim();
        if (!LlmSettings.IsHttpUrl(baseUrl))
        {
            throw new BadRequestException("The base URL must start with http:// or https://.", "baseUrl");
        }
        if (string.IsNullOrWhiteSpace(request.Model))
        {
            throw new BadRequestException("Choose a model.", "model");
        }
        CheckTimeout(request.RequestTimeoutSeconds);
        var mode = ParseMode(request.NewPeopleMode, "newPeopleMode");
        var templateId = await FixedTemplateAsync(mode, request.NewPeopleTemplateId, user.Id, "newPeopleTemplateId", serverOnly: true);

        var row = await db.LlmSettings.SingleOrDefaultAsync(r => r.Id == LlmSettingsRow.SINGLE_ID);
        if (row == null)
        {
            row = new LlmSettingsRow();
            db.LlmSettings.Add(row);
        }
        // A field the environment sets is not the database's to change.
        if (LlmEnvironment.Text(configuration, LlmSetup.BASE_URL_KEY) == null)
        {
            row.BaseUrl = baseUrl;
        }
        if (LlmEnvironment.Text(configuration, LlmSetup.MODEL_KEY) == null)
        {
            row.Model = request.Model.Trim();
        }
        if (LlmEnvironment.ContextTokens(configuration) == null)
        {
            row.ContextTokens = request.ContextTokens;
        }
        if (LlmEnvironment.RequestTimeoutSeconds(configuration) == null)
        {
            row.RequestTimeoutSeconds = request.RequestTimeoutSeconds;
        }
        // No key in the request (or an empty one) keeps the stored key: the form only sends one to replace it.
        if (LlmEnvironment.Text(configuration, LlmSetup.API_KEY_KEY) == null && !string.IsNullOrWhiteSpace(request.ApiKey))
        {
            var key = request.ApiKey.Trim();
            row.ProtectedApiKey = _protector.Protect(key);
            row.KeyLast4 = LastFour(key);
        }
        else if (LlmEnvironment.Text(configuration, LlmSetup.API_KEY_KEY) == null && request.ClearApiKey == true)
        {
            row.ProtectedApiKey = null;
            row.KeyLast4 = null;
        }
        row.AutoSummarise = request.AutoSummarise;
        row.DefaultMode = mode;
        row.DefaultTemplateId = templateId;
        await db.SaveChangesAsync();
        return await GetAsync();
    }

    public async Task<SummarySettingsView> UpdateMineAsync(MySummaryDefaultRequest request)
    {
        var current = await CurrentUserAsync();
        var mode = ParseMode(request.Mode, "mode");
        var templateId = await FixedTemplateAsync(mode, request.TemplateId, current.Id, "templateId", serverOnly: false);

        var user = await db.Users.SingleAsync(u => u.Id == current.Id);
        user.SummaryMode = mode;
        user.SummaryTemplateId = templateId;
        await db.SaveChangesAsync();
        return await GetAsync();
    }

    public async Task<TestConnectionResult> TestAsync(TestConnectionRequest request)
    {
        var baseUrl = request.BaseUrl.Trim();
        if (!LlmSettings.IsHttpUrl(baseUrl))
        {
            throw new BadRequestException("The base URL must start with http:// or https://.", "baseUrl");
        }
        CheckTimeout(request.RequestTimeoutSeconds);
        var saved = (await llmSettings.GetAsync(CancellationToken.None)).Endpoint;
        var timeoutSeconds = request.RequestTimeoutSeconds ?? saved?.RequestTimeoutSeconds ?? LlmSetup.DEFAULT_REQUEST_TIMEOUT_SECONDS;
        var model = request.Model?.Trim() ?? string.Empty;
        // No key in the form means the key that is saved (or set by the environment).
        var key = string.IsNullOrWhiteSpace(request.ApiKey) ? saved?.ApiKey : request.ApiKey.Trim();
        var endpoint = new LlmEndpoint(baseUrl.TrimEnd('/'), key, model, request.ContextTokens, timeoutSeconds);

        try
        {
            var models = await ModelsOrEmptyAsync(endpoint);
            if (model.Length > 0 && models.Count > 0 && !models.Contains(model))
            {
                return Failed(
                    $"The server has no model called {model}",
                    $"{endpoint.Host} has {string.Join(", ", models.Take(10))}. Pick one.",
                    models);
            }
            if (model.Length == 0)
            {
                return Failed("Choose a model to test", models.Count > 0 ? $"{endpoint.Host} has {string.Join(", ", models.Take(10))}." : null, models);
            }

            var started = clock.GetTimestamp();
            await llm.CompleteAsync(endpoint, [new LlmMessage(LlmRole.User, "Reply with the single word: ok")], CancellationToken.None);
            var seconds = Math.Round(clock.GetElapsedTime(started).TotalSeconds, 1);
            var parts = TokenEstimate.PartsForWords(TEST_TRANSCRIPT_WORDS, request.ContextTokens);
            var estimate = parts == 1 ? "one part" : $"about {parts} parts";
            return new TestConnectionResult(
                true,
                $"The model answered in {seconds.ToString("0.0", CultureInfo.InvariantCulture)} s",
                $"With {request.ContextTokens.ToString("N0", CultureInfo.InvariantCulture)} tokens, a 1-hour transcript (about 9,000 words) is summarised in {estimate}.",
                models,
                seconds,
                estimate);
        }
        catch (LlmFailureException failure)
        {
            return Failed(TitleOf(failure.Failure.Kind), failure.Failure.Message, []);
        }
    }

    private static void CheckTimeout(int? seconds)
    {
        if (seconds is < LlmSetup.MIN_REQUEST_TIMEOUT_SECONDS or > LlmSetup.MAX_REQUEST_TIMEOUT_SECONDS)
        {
            throw new BadRequestException(
                $"Choose a request timeout from {LlmSetup.MIN_REQUEST_TIMEOUT_SECONDS} to {LlmSetup.MAX_REQUEST_TIMEOUT_SECONDS} seconds.",
                "requestTimeoutSeconds");
        }
    }

    // A server that has no model list still works; every other failure of the list is the answer.
    private async Task<IReadOnlyList<string>> ModelsOrEmptyAsync(LlmEndpoint endpoint)
    {
        try
        {
            return await llm.ListModelsAsync(endpoint, CancellationToken.None);
        }
        catch (LlmFailureException failure) when (failure.Failure.Kind == LlmFailureKind.BadResponse)
        {
            return [];
        }
    }

    private static TestConnectionResult Failed(string message, string? detail, IReadOnlyList<string> models)
        => new(false, message, detail, models, null, null);

    private static string TitleOf(LlmFailureKind kind) => kind switch
    {
        LlmFailureKind.Unauthorized => "Couldn't connect: the API key was turned down",
        LlmFailureKind.Unreachable => "Couldn't connect: the server didn't answer",
        LlmFailureKind.TimedOut => "Couldn't connect: the server took too long",
        LlmFailureKind.ModelNotFound => "Couldn't connect: no such model",
        LlmFailureKind.RateLimited => "Couldn't connect: too many requests",
        LlmFailureKind.ContextTooLong => "Couldn't connect: the request was too long for the model",
        LlmFailureKind.ServerError => "Couldn't connect: the server had an error",
        _ => "Couldn't connect: the answer wasn't what a chat model gives",
    };

    private async Task<(Guid Id, bool IsAdmin, SummaryMode? Mode, Guid? TemplateId)> CurrentUserAsync()
    {
        var id = currentUser.Id ?? throw new InvalidOperationException("Settings need a signed-in person.");
        var user = await db.Users.AsNoTracking().SingleAsync(u => u.Id == id);
        return (user.Id, user.IsAdmin, user.SummaryMode, user.SummaryTemplateId);
    }

    private async Task<IReadOnlyList<DefaultChoiceView>> ChoicesAsync(Guid userId)
    {
        var usable = await templates.UsableByAsync(userId, CancellationToken.None);
        var ids = usable.Select(t => t.Id).ToList();
        var rows = await db.SummaryTemplates.AsNoTracking().Where(t => ids.Contains(t.Id)).ToDictionaryAsync(t => t.Id);
        return [.. usable.Select(t => new DefaultChoiceView(t.Id, t.Name, KindOf(rows.GetValueOrDefault(t.Id)), t.InDetect))];
    }

    private static string KindOf(SummaryTemplate? row) => row switch
    {
        { Scope: SummaryTemplateScope.Personal } => "personal",
        { BuiltInKey: not null } => "builtIn",
        _ => "server",
    };

    private static YourDefaultView YourDefaultOf(
        (Guid Id, bool IsAdmin, SummaryMode? Mode, Guid? TemplateId) user,
        LlmSetup setup,
        IReadOnlyList<DefaultChoiceView> choices)
    {
        var mode = user.Mode ?? setup.DefaultMode;
        var templateId = user.Mode == null ? setup.DefaultTemplateId : user.TemplateId;
        var chosen = mode == SummaryMode.Fixed ? choices.FirstOrDefault(c => c.Id == templateId) : null;
        return chosen == null
            ? new YourDefaultView(SummaryModes.DETECT, null, null, choices)
            : new YourDefaultView(SummaryModes.FIXED, chosen.Id, chosen.Name, choices);
    }

    private async Task<PrivacyView> PrivacyAsync(LlmSetup setup)
    {
        if (setup.Endpoint == null)
        {
            return new PrivacyView(false, null, null, null, null);
        }
        var adminName = await db.Users.AsNoTracking()
            .Where(u => u.IsAdmin && u.State == UserState.Approved)
            .OrderBy(u => u.CreatedAt)
            .Select(u => u.Name)
            .FirstOrDefaultAsync();
        return new PrivacyView(true, setup.Endpoint.Host, setup.Endpoint.BaseUrl, setup.Endpoint.Model, adminName);
    }

    private async Task<AdminSettingsView> AdminPartAsync(LlmSetup setup, IReadOnlyList<DefaultChoiceView> choices)
    {
        var row = await db.LlmSettings.AsNoTracking().SingleOrDefaultAsync(r => r.Id == LlmSettingsRow.SINGLE_ID);
        var envKey = LlmEnvironment.Text(configuration, LlmSetup.API_KEY_KEY);
        var keyHint = envKey != null ? LastFour(envKey) : row?.KeyLast4;
        var hasKey = envKey != null || !string.IsNullOrEmpty(row?.ProtectedApiKey);
        var locked = new LockedByView(
            LockName(LlmSetup.BASE_URL_KEY, LlmEnvironment.Text(configuration, LlmSetup.BASE_URL_KEY) != null),
            LockName(LlmSetup.API_KEY_KEY, envKey != null),
            LockName(LlmSetup.MODEL_KEY, LlmEnvironment.Text(configuration, LlmSetup.MODEL_KEY) != null),
            LockName(LlmSetup.CONTEXT_TOKENS_KEY, LlmEnvironment.ContextTokens(configuration) != null),
            LockName(LlmSetup.REQUEST_TIMEOUT_SECONDS_KEY, LlmEnvironment.RequestTimeoutSeconds(configuration) != null));
        var endpoint = new EndpointView(
            setup.Endpoint?.BaseUrl ?? LlmEnvironment.Text(configuration, LlmSetup.BASE_URL_KEY) ?? row?.BaseUrl ?? string.Empty,
            setup.Endpoint?.Model ?? LlmEnvironment.Text(configuration, LlmSetup.MODEL_KEY) ?? row?.Model ?? string.Empty,
            setup.Endpoint?.ContextTokens ?? LlmEnvironment.ContextTokens(configuration) ?? row?.ContextTokens ?? LlmSetup.DEFAULT_CONTEXT_TOKENS,
            LlmEnvironment.RequestTimeoutSeconds(configuration) ?? row?.RequestTimeoutSeconds ?? LlmSetup.DEFAULT_REQUEST_TIMEOUT_SECONDS,
            hasKey,
            hasKey ? keyHint : null,
            locked);

        var fixedChoice = setup.DefaultMode == SummaryMode.Fixed ? choices.FirstOrDefault(c => c.Id == setup.DefaultTemplateId) : null;
        var defaults = new AdminDefaultsView(
            setup.AutoSummarise,
            fixedChoice == null ? SummaryModes.DETECT : SummaryModes.FIXED,
            fixedChoice?.Id,
            fixedChoice?.Name,
            await backfill.StatusAsync());
        return new AdminSettingsView(endpoint, defaults);
    }

    private static string? LockName(string key, bool isSet) => isSet ? key : null;

    private static string LastFour(string key) => key.Length <= 4 ? key : key[^4..];

    private static SummaryMode ParseMode(string mode, string field) => mode switch
    {
        SummaryModes.DETECT => SummaryMode.Detect,
        SummaryModes.FIXED => SummaryMode.Fixed,
        _ => throw new BadRequestException("Choose Detect or a fixed template.", field),
    };

    // The template a fixed default points at: it must exist and be one the person can use; the server's default must be a server
    // template, since it applies to people who can't see another person's own.
    private async Task<Guid?> FixedTemplateAsync(SummaryMode mode, Guid? templateId, Guid userId, string field, bool serverOnly)
    {
        if (mode == SummaryMode.Detect)
        {
            return null;
        }
        if (templateId == null || await templates.FindAsync(templateId.Value, userId, CancellationToken.None) == null)
        {
            throw new BadRequestException("Choose a template you can use.", field);
        }
        if (serverOnly && !await db.SummaryTemplates.AnyAsync(t => t.Id == templateId && t.Scope == SummaryTemplateScope.Server))
        {
            throw new BadRequestException("Choose a server template.", field);
        }
        return templateId;
    }
}
