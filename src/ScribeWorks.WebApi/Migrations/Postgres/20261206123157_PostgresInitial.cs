using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace ScribeWorks.WebApi.Migrations.Postgres
{
    /// <inheritdoc />
    public partial class PostgresInitial : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "DataProtectionKeys",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    FriendlyName = table.Column<string>(type: "text", nullable: true),
                    Xml = table.Column<string>(type: "text", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DataProtectionKeys", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "OAuthClients",
                columns: table => new
                {
                    ClientId = table.Column<string>(type: "text", nullable: false),
                    ClientName = table.Column<string>(type: "text", nullable: false),
                    ClientUri = table.Column<string>(type: "text", nullable: true),
                    RedirectUrisJson = table.Column<string>(type: "text", nullable: false),
                    CreatedAt = table.Column<long>(type: "bigint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_OAuthClients", x => x.ClientId);
                });

            migrationBuilder.CreateTable(
                name: "ServerSettings",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false),
                    AgentsEnabled = table.Column<bool>(type: "boolean", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ServerSettings", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "OAuthRequests",
                columns: table => new
                {
                    Id = table.Column<string>(type: "text", nullable: false),
                    ClientId = table.Column<string>(type: "text", nullable: false),
                    RedirectUri = table.Column<string>(type: "text", nullable: false),
                    State = table.Column<string>(type: "text", nullable: true),
                    CodeChallenge = table.Column<string>(type: "text", nullable: false),
                    Scope = table.Column<string>(type: "text", nullable: false),
                    Resource = table.Column<string>(type: "text", nullable: false),
                    ExpiresAt = table.Column<long>(type: "bigint", nullable: false),
                    ConsumedAt = table.Column<long>(type: "bigint", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_OAuthRequests", x => x.Id);
                    table.ForeignKey(
                        name: "FK_OAuthRequests_OAuthClients_ClientId",
                        column: x => x.ClientId,
                        principalTable: "OAuthClients",
                        principalColumn: "ClientId",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "AgentActivity",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    ConnectionId = table.Column<Guid>(type: "uuid", nullable: false),
                    ClientName = table.Column<string>(type: "text", nullable: false),
                    Tool = table.Column<string>(type: "text", nullable: false),
                    RecordingId = table.Column<Guid>(type: "uuid", nullable: true),
                    Target = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: false),
                    Result = table.Column<string>(type: "text", nullable: false),
                    At = table.Column<long>(type: "bigint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AgentActivity", x => x.Id);
                    table.CheckConstraint("CK_AgentActivity_Target_Length", "length(\"Target\") <= 300");
                });

            migrationBuilder.CreateTable(
                name: "AgentConnections",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    ClientId = table.Column<string>(type: "text", nullable: false),
                    ClientName = table.Column<string>(type: "text", nullable: false),
                    ClientSite = table.Column<string>(type: "text", nullable: false),
                    Scope = table.Column<string>(type: "text", nullable: false),
                    ConnectedAt = table.Column<long>(type: "bigint", nullable: false),
                    LastUsedAt = table.Column<long>(type: "bigint", nullable: true),
                    RefreshExpiresAt = table.Column<long>(type: "bigint", nullable: false),
                    RevokedAt = table.Column<long>(type: "bigint", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AgentConnections", x => x.Id);
                    table.ForeignKey(
                        name: "FK_AgentConnections_OAuthClients_ClientId",
                        column: x => x.ClientId,
                        principalTable: "OAuthClients",
                        principalColumn: "ClientId",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "AgentTokens",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    ConnectionId = table.Column<Guid>(type: "uuid", nullable: false),
                    Kind = table.Column<string>(type: "text", nullable: false),
                    Hash = table.Column<string>(type: "text", nullable: false),
                    ExpiresAt = table.Column<long>(type: "bigint", nullable: false),
                    UsedAt = table.Column<long>(type: "bigint", nullable: true),
                    RevokedAt = table.Column<long>(type: "bigint", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AgentTokens", x => x.Id);
                    table.ForeignKey(
                        name: "FK_AgentTokens_AgentConnections_ConnectionId",
                        column: x => x.ConnectionId,
                        principalTable: "AgentConnections",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "CleanSegments",
                columns: table => new
                {
                    RecordingId = table.Column<Guid>(type: "uuid", nullable: false),
                    Index = table.Column<int>(type: "integer", nullable: false),
                    Text = table.Column<string>(type: "text", nullable: false),
                    ParagraphStart = table.Column<bool>(type: "boolean", nullable: false),
                    KeptRaw = table.Column<bool>(type: "boolean", nullable: false),
                    FixesJson = table.Column<string>(type: "text", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CleanSegments", x => new { x.RecordingId, x.Index });
                });

            migrationBuilder.CreateTable(
                name: "CleanTranscripts",
                columns: table => new
                {
                    RecordingId = table.Column<Guid>(type: "uuid", nullable: false),
                    State = table.Column<string>(type: "text", nullable: false),
                    Mode = table.Column<string>(type: "text", nullable: true),
                    RequestedMode = table.Column<string>(type: "text", nullable: false),
                    Reason = table.Column<string>(type: "text", nullable: false),
                    RequestedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    TriggerTermId = table.Column<Guid>(type: "uuid", nullable: true),
                    PartsDone = table.Column<int>(type: "integer", nullable: false),
                    PartsTotal = table.Column<int>(type: "integer", nullable: false),
                    FailedPartsJson = table.Column<string>(type: "text", nullable: false),
                    FailureKind = table.Column<string>(type: "text", nullable: true),
                    QueuedAt = table.Column<long>(type: "bigint", nullable: false),
                    StartedAt = table.Column<long>(type: "bigint", nullable: true),
                    RerunRequested = table.Column<bool>(type: "boolean", nullable: false),
                    CleanedAt = table.Column<long>(type: "bigint", nullable: true),
                    ModelName = table.Column<string>(type: "text", nullable: true),
                    RemovedWords = table.Column<int>(type: "integer", nullable: false),
                    Rewrites = table.Column<int>(type: "integer", nullable: false),
                    VocabularyFixes = table.Column<int>(type: "integer", nullable: false),
                    KeptRawCount = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CleanTranscripts", x => x.RecordingId);
                });

            migrationBuilder.CreateTable(
                name: "DeviceSessions",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    DeviceName = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    SecretHash = table.Column<string>(type: "text", nullable: false),
                    CreatedAt = table.Column<long>(type: "bigint", nullable: false),
                    LastUsedAt = table.Column<long>(type: "bigint", nullable: false),
                    ExpiresAt = table.Column<long>(type: "bigint", nullable: false),
                    EndedAt = table.Column<long>(type: "bigint", nullable: true),
                    EndReason = table.Column<string>(type: "text", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DeviceSessions", x => x.Id);
                    table.CheckConstraint("CK_DeviceSessions_DeviceName_Length", "length(\"DeviceName\") <= 80");
                    table.CheckConstraint("CK_DeviceSessions_EndReason", "\"EndReason\" IS NULL OR \"EndReason\" IN ('AppSignOut', 'WebSignOut', 'Expired', 'AccessChanged')");
                });

            migrationBuilder.CreateTable(
                name: "DeviceSignInCodes",
                columns: table => new
                {
                    CodeHash = table.Column<string>(type: "text", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    DeviceName = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    Challenge = table.Column<string>(type: "text", nullable: false),
                    CreatedAt = table.Column<long>(type: "bigint", nullable: false),
                    UsedAt = table.Column<long>(type: "bigint", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DeviceSignInCodes", x => x.CodeHash);
                    table.CheckConstraint("CK_DeviceSignInCodes_DeviceName_Length", "length(\"DeviceName\") <= 80");
                });

            migrationBuilder.CreateTable(
                name: "Invites",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    Email = table.Column<string>(type: "text", nullable: false),
                    IsAdmin = table.Column<bool>(type: "boolean", nullable: false),
                    TokenHash = table.Column<string>(type: "text", nullable: false),
                    InvitedByUserId = table.Column<Guid>(type: "uuid", nullable: false),
                    CreatedAt = table.Column<long>(type: "bigint", nullable: false),
                    ExpiresAt = table.Column<long>(type: "bigint", nullable: false),
                    UsedAt = table.Column<long>(type: "bigint", nullable: true),
                    UsedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    CancelledAt = table.Column<long>(type: "bigint", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Invites", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "LlmSettings",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false),
                    BaseUrl = table.Column<string>(type: "text", nullable: true),
                    ProtectedApiKey = table.Column<string>(type: "text", nullable: true),
                    KeyLast4 = table.Column<string>(type: "text", nullable: true),
                    Model = table.Column<string>(type: "text", nullable: true),
                    ContextTokens = table.Column<int>(type: "integer", nullable: true),
                    RequestTimeoutSeconds = table.Column<int>(type: "integer", nullable: true),
                    AutoSummarise = table.Column<bool>(type: "boolean", nullable: false),
                    DefaultMode = table.Column<string>(type: "text", nullable: false),
                    DefaultTemplateId = table.Column<Guid>(type: "uuid", nullable: true),
                    BackfillRunning = table.Column<bool>(type: "boolean", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_LlmSettings", x => x.Id);
                    table.CheckConstraint("CK_LlmSettings_Single", "\"Id\" = 1");
                });

            migrationBuilder.CreateTable(
                name: "OAuthCodes",
                columns: table => new
                {
                    CodeHash = table.Column<string>(type: "text", nullable: false),
                    ClientId = table.Column<string>(type: "text", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    ConnectionId = table.Column<Guid>(type: "uuid", nullable: false),
                    RedirectUri = table.Column<string>(type: "text", nullable: false),
                    CodeChallenge = table.Column<string>(type: "text", nullable: false),
                    Scope = table.Column<string>(type: "text", nullable: false),
                    Resource = table.Column<string>(type: "text", nullable: false),
                    ExpiresAt = table.Column<long>(type: "bigint", nullable: false),
                    RedeemedAt = table.Column<long>(type: "bigint", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_OAuthCodes", x => x.CodeHash);
                    table.ForeignKey(
                        name: "FK_OAuthCodes_AgentConnections_ConnectionId",
                        column: x => x.ConnectionId,
                        principalTable: "AgentConnections",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_OAuthCodes_OAuthClients_ClientId",
                        column: x => x.ClientId,
                        principalTable: "OAuthClients",
                        principalColumn: "ClientId",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "Recordings",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    SourceKind = table.Column<string>(type: "text", nullable: false),
                    SourceName = table.Column<string>(type: "text", nullable: false),
                    ExternalId = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    Title = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    RecordedAt = table.Column<long>(type: "bigint", nullable: false),
                    RecordedOffsetMinutes = table.Column<int>(type: "integer", nullable: false),
                    DurationMs = table.Column<long>(type: "bigint", nullable: false),
                    PhoneName = table.Column<string>(type: "text", nullable: true),
                    Language = table.Column<string>(type: "text", nullable: true),
                    Engine = table.Column<string>(type: "text", nullable: true),
                    Words = table.Column<int>(type: "integer", nullable: false),
                    AudioBlobKey = table.Column<string>(type: "text", nullable: true),
                    AudioContentType = table.Column<string>(type: "text", nullable: true),
                    AudioBytes = table.Column<long>(type: "bigint", nullable: true),
                    UploadedAt = table.Column<long>(type: "bigint", nullable: false),
                    CopiedAt = table.Column<long>(type: "bigint", nullable: true),
                    TranscribedAt = table.Column<long>(type: "bigint", nullable: true),
                    SendToWebhooks = table.Column<bool>(type: "boolean", nullable: false),
                    DeletedAt = table.Column<long>(type: "bigint", nullable: true),
                    LinkScope = table.Column<string>(type: "text", nullable: false, defaultValue: "People"),
                    SpeakersState = table.Column<string>(type: "text", nullable: false, defaultValue: "None"),
                    SpeakersProgress = table.Column<int>(type: "integer", nullable: false),
                    SpeakersError = table.Column<string>(type: "text", nullable: true),
                    SpeakersFoundAt = table.Column<long>(type: "bigint", nullable: true),
                    SpeakersEngine = table.Column<string>(type: "text", nullable: true),
                    SpeakersExpected = table.Column<int>(type: "integer", nullable: true),
                    SpeakersKeepFixes = table.Column<bool>(type: "boolean", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Recordings", x => x.Id);
                    table.CheckConstraint("CK_Recordings_ExternalId_Length", "length(\"ExternalId\") <= 200");
                    table.CheckConstraint("CK_Recordings_Title_Length", "length(\"Title\") <= 200");
                });

            migrationBuilder.CreateTable(
                name: "Speakers",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    RecordingId = table.Column<Guid>(type: "uuid", nullable: false),
                    Number = table.Column<int>(type: "integer", nullable: false),
                    Name = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: true),
                    MergedIntoId = table.Column<Guid>(type: "uuid", nullable: true),
                    RemovedAt = table.Column<long>(type: "bigint", nullable: true),
                    CreatedAt = table.Column<long>(type: "bigint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Speakers", x => x.Id);
                    table.CheckConstraint("CK_Speakers_Name_Length", "length(\"Name\") <= 100");
                    table.ForeignKey(
                        name: "FK_Speakers_Recordings_RecordingId",
                        column: x => x.RecordingId,
                        principalTable: "Recordings",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_Speakers_Speakers_MergedIntoId",
                        column: x => x.MergedIntoId,
                        principalTable: "Speakers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "Summaries",
                columns: table => new
                {
                    RecordingId = table.Column<Guid>(type: "uuid", nullable: false),
                    State = table.Column<string>(type: "text", nullable: false),
                    Reason = table.Column<string>(type: "text", nullable: false),
                    RequestedTemplateId = table.Column<Guid>(type: "uuid", nullable: true),
                    QueuedAt = table.Column<long>(type: "bigint", nullable: false),
                    Position = table.Column<int>(type: "integer", nullable: true),
                    StartedAt = table.Column<long>(type: "bigint", nullable: true),
                    UpdatedAt = table.Column<long>(type: "bigint", nullable: false),
                    CurrentVersionNumber = table.Column<int>(type: "integer", nullable: true),
                    LatestVersionNumber = table.Column<int>(type: "integer", nullable: false),
                    TemplateId = table.Column<Guid>(type: "uuid", nullable: true),
                    TemplateName = table.Column<string>(type: "text", nullable: true),
                    TemplateVersion = table.Column<int>(type: "integer", nullable: true),
                    Detected = table.Column<bool>(type: "boolean", nullable: false),
                    NotSure = table.Column<bool>(type: "boolean", nullable: false),
                    DetectConfidence = table.Column<int>(type: "integer", nullable: true),
                    RunnerUpTemplateId = table.Column<Guid>(type: "uuid", nullable: true),
                    RunnerUpTemplateName = table.Column<string>(type: "text", nullable: true),
                    RunnerUpConfidence = table.Column<int>(type: "integer", nullable: true),
                    DetectTopTemplateId = table.Column<Guid>(type: "uuid", nullable: true),
                    DetectTopTemplateName = table.Column<string>(type: "text", nullable: true),
                    RequestedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    SampleFromMs = table.Column<long>(type: "bigint", nullable: true),
                    SampleToMs = table.Column<long>(type: "bigint", nullable: true),
                    PartsDone = table.Column<int>(type: "integer", nullable: false),
                    PartsTotal = table.Column<int>(type: "integer", nullable: false),
                    Error = table.Column<string>(type: "text", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Summaries", x => x.RecordingId);
                    table.ForeignKey(
                        name: "FK_Summaries_Recordings_RecordingId",
                        column: x => x.RecordingId,
                        principalTable: "Recordings",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "RecordingSegments",
                columns: table => new
                {
                    RecordingId = table.Column<Guid>(type: "uuid", nullable: false),
                    Index = table.Column<int>(type: "integer", nullable: false),
                    StartMs = table.Column<long>(type: "bigint", nullable: false),
                    EndMs = table.Column<long>(type: "bigint", nullable: false),
                    Text = table.Column<string>(type: "text", nullable: false),
                    MachineSpeakerId = table.Column<Guid>(type: "uuid", nullable: true),
                    HandSpeakerId = table.Column<Guid>(type: "uuid", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_RecordingSegments", x => new { x.RecordingId, x.Index });
                    table.ForeignKey(
                        name: "FK_RecordingSegments_Recordings_RecordingId",
                        column: x => x.RecordingId,
                        principalTable: "Recordings",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_RecordingSegments_Speakers_HandSpeakerId",
                        column: x => x.HandSpeakerId,
                        principalTable: "Speakers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_RecordingSegments_Speakers_MachineSpeakerId",
                        column: x => x.MachineSpeakerId,
                        principalTable: "Speakers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "SummaryParts",
                columns: table => new
                {
                    RecordingId = table.Column<Guid>(type: "uuid", nullable: false),
                    Index = table.Column<int>(type: "integer", nullable: false),
                    FirstSegmentIndex = table.Column<int>(type: "integer", nullable: false),
                    LastSegmentIndex = table.Column<int>(type: "integer", nullable: false),
                    Notes = table.Column<string>(type: "text", nullable: false),
                    CreatedAt = table.Column<long>(type: "bigint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SummaryParts", x => new { x.RecordingId, x.Index });
                    table.ForeignKey(
                        name: "FK_SummaryParts_Summaries_RecordingId",
                        column: x => x.RecordingId,
                        principalTable: "Summaries",
                        principalColumn: "RecordingId",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "SummaryVersions",
                columns: table => new
                {
                    RecordingId = table.Column<Guid>(type: "uuid", nullable: false),
                    Number = table.Column<int>(type: "integer", nullable: false),
                    Markdown = table.Column<string>(type: "text", nullable: false),
                    Kind = table.Column<string>(type: "text", nullable: false),
                    TemplateId = table.Column<Guid>(type: "uuid", nullable: true),
                    TemplateName = table.Column<string>(type: "text", nullable: true),
                    TemplateVersion = table.Column<int>(type: "integer", nullable: true),
                    Detected = table.Column<bool>(type: "boolean", nullable: false),
                    Model = table.Column<string>(type: "text", nullable: true),
                    Host = table.Column<string>(type: "text", nullable: true),
                    Parts = table.Column<int>(type: "integer", nullable: false),
                    ByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    MadeAt = table.Column<long>(type: "bigint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SummaryVersions", x => new { x.RecordingId, x.Number });
                    table.ForeignKey(
                        name: "FK_SummaryVersions_Summaries_RecordingId",
                        column: x => x.RecordingId,
                        principalTable: "Summaries",
                        principalColumn: "RecordingId",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "RecordingShares",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    RecordingId = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    Via = table.Column<string>(type: "text", nullable: false),
                    CreatedAt = table.Column<long>(type: "bigint", nullable: false),
                    LastOpenedAt = table.Column<long>(type: "bigint", nullable: true),
                    HiddenAt = table.Column<long>(type: "bigint", nullable: true),
                    RevokedAt = table.Column<long>(type: "bigint", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_RecordingShares", x => x.Id);
                    table.ForeignKey(
                        name: "FK_RecordingShares_Recordings_RecordingId",
                        column: x => x.RecordingId,
                        principalTable: "Recordings",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "SummaryTemplates",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    Scope = table.Column<string>(type: "text", nullable: false),
                    OwnerUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    BuiltInKey = table.Column<string>(type: "text", nullable: true),
                    BuiltInContentVersion = table.Column<int>(type: "integer", nullable: false),
                    Name = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: false),
                    DuplicatedFromName = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: true),
                    WhenToUse = table.Column<string>(type: "text", nullable: false),
                    Instructions = table.Column<string>(type: "text", nullable: false),
                    InDetect = table.Column<bool>(type: "boolean", nullable: false),
                    Version = table.Column<int>(type: "integer", nullable: false),
                    Changed = table.Column<bool>(type: "boolean", nullable: false),
                    SortOrder = table.Column<int>(type: "integer", nullable: false),
                    CreatedAt = table.Column<long>(type: "bigint", nullable: false),
                    UpdatedAt = table.Column<long>(type: "bigint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SummaryTemplates", x => x.Id);
                    table.CheckConstraint("CK_SummaryTemplates_Name_Length", "length(\"Name\") <= 60");
                });

            migrationBuilder.CreateTable(
                name: "SummaryTemplateSections",
                columns: table => new
                {
                    TemplateId = table.Column<Guid>(type: "uuid", nullable: false),
                    Position = table.Column<int>(type: "integer", nullable: false),
                    Heading = table.Column<string>(type: "text", nullable: false),
                    Instruction = table.Column<string>(type: "text", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SummaryTemplateSections", x => new { x.TemplateId, x.Position });
                    table.ForeignKey(
                        name: "FK_SummaryTemplateSections_SummaryTemplates_TemplateId",
                        column: x => x.TemplateId,
                        principalTable: "SummaryTemplates",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "Users",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    Email = table.Column<string>(type: "text", nullable: false),
                    Name = table.Column<string>(type: "text", nullable: false),
                    PhotoUrl = table.Column<string>(type: "text", nullable: true),
                    State = table.Column<string>(type: "text", nullable: false),
                    IsAdmin = table.Column<bool>(type: "boolean", nullable: false),
                    CreatedAt = table.Column<long>(type: "bigint", nullable: false),
                    SummaryMode = table.Column<string>(type: "text", nullable: true),
                    SummaryTemplateId = table.Column<Guid>(type: "uuid", nullable: true),
                    CleanupAuto = table.Column<bool>(type: "boolean", nullable: false, defaultValue: true),
                    CleanupDefaultMode = table.Column<string>(type: "text", nullable: false, defaultValue: "Light"),
                    CleanupOpenIn = table.Column<string>(type: "text", nullable: false, defaultValue: "Clean")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Users", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Users_SummaryTemplates_SummaryTemplateId",
                        column: x => x.SummaryTemplateId,
                        principalTable: "SummaryTemplates",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                });

            migrationBuilder.CreateTable(
                name: "VocabularyTerms",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    OwnerUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    WriteAs = table.Column<string>(type: "text", nullable: false),
                    Note = table.Column<string>(type: "text", nullable: true),
                    Source = table.Column<string>(type: "text", nullable: false),
                    AddedByUserId = table.Column<Guid>(type: "uuid", nullable: false),
                    AddedAt = table.Column<long>(type: "bigint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_VocabularyTerms", x => x.Id);
                    table.ForeignKey(
                        name: "FK_VocabularyTerms_Users_OwnerUserId",
                        column: x => x.OwnerUserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "Webhooks",
                columns: table => new
                {
                    Id = table.Column<string>(type: "text", nullable: false),
                    Scope = table.Column<string>(type: "text", nullable: false),
                    OwnerId = table.Column<Guid>(type: "uuid", nullable: false),
                    Name = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    Url = table.Column<string>(type: "character varying(2000)", maxLength: 2000, nullable: false),
                    Events = table.Column<string>(type: "text", nullable: false),
                    IncludeText = table.Column<bool>(type: "boolean", nullable: false),
                    Active = table.Column<bool>(type: "boolean", nullable: false),
                    TurnedOffAt = table.Column<long>(type: "bigint", nullable: true),
                    TurnedOffReason = table.Column<string>(type: "text", nullable: true),
                    ConsecutiveFailures = table.Column<int>(type: "integer", nullable: false),
                    FailingSince = table.Column<long>(type: "bigint", nullable: true),
                    SecretProtected = table.Column<string>(type: "text", nullable: false),
                    SecretHint = table.Column<string>(type: "text", nullable: false),
                    OldSecretProtected = table.Column<string>(type: "text", nullable: true),
                    OldSecretUntil = table.Column<long>(type: "bigint", nullable: true),
                    CreatedAt = table.Column<long>(type: "bigint", nullable: false),
                    DeletedAt = table.Column<long>(type: "bigint", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Webhooks", x => x.Id);
                    table.CheckConstraint("CK_Webhooks_Name_Length", "length(\"Name\") BETWEEN 1 AND 80");
                    table.CheckConstraint("CK_Webhooks_Scope", "\"Scope\" IN ('User', 'Server')");
                    table.CheckConstraint("CK_Webhooks_Url_Length", "length(\"Url\") <= 2000");
                    table.ForeignKey(
                        name: "FK_Webhooks_Users_OwnerId",
                        column: x => x.OwnerId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "VocabularyApplications",
                columns: table => new
                {
                    TermId = table.Column<Guid>(type: "uuid", nullable: false),
                    RecordingId = table.Column<Guid>(type: "uuid", nullable: false),
                    Count = table.Column<int>(type: "integer", nullable: false),
                    LastAppliedAt = table.Column<long>(type: "bigint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_VocabularyApplications", x => new { x.TermId, x.RecordingId });
                    table.ForeignKey(
                        name: "FK_VocabularyApplications_Recordings_RecordingId",
                        column: x => x.RecordingId,
                        principalTable: "Recordings",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_VocabularyApplications_VocabularyTerms_TermId",
                        column: x => x.TermId,
                        principalTable: "VocabularyTerms",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "VocabularyHeardAs",
                columns: table => new
                {
                    TermId = table.Column<Guid>(type: "uuid", nullable: false),
                    Text = table.Column<string>(type: "text", nullable: false),
                    AddedAt = table.Column<long>(type: "bigint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_VocabularyHeardAs", x => new { x.TermId, x.Text });
                    table.ForeignKey(
                        name: "FK_VocabularyHeardAs_VocabularyTerms_TermId",
                        column: x => x.TermId,
                        principalTable: "VocabularyTerms",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "WebhookDeliveries",
                columns: table => new
                {
                    Id = table.Column<string>(type: "text", nullable: false),
                    WebhookId = table.Column<string>(type: "text", nullable: false),
                    EventId = table.Column<string>(type: "text", nullable: false),
                    EventType = table.Column<string>(type: "text", nullable: false),
                    RecordingId = table.Column<Guid>(type: "uuid", nullable: true),
                    RecordingTitle = table.Column<string>(type: "text", nullable: false),
                    OwnerName = table.Column<string>(type: "text", nullable: false),
                    Body = table.Column<string>(type: "text", nullable: true),
                    Status = table.Column<string>(type: "text", nullable: false),
                    SkipReason = table.Column<string>(type: "text", nullable: true),
                    Tries = table.Column<int>(type: "integer", nullable: false),
                    NextTryAt = table.Column<long>(type: "bigint", nullable: true),
                    IsTest = table.Column<bool>(type: "boolean", nullable: false),
                    CreatedAt = table.Column<long>(type: "bigint", nullable: false),
                    LastStatusCode = table.Column<int>(type: "integer", nullable: true),
                    LastError = table.Column<string>(type: "text", nullable: true),
                    LastDurationMs = table.Column<long>(type: "bigint", nullable: true),
                    LastTryAt = table.Column<long>(type: "bigint", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_WebhookDeliveries", x => x.Id);
                    table.CheckConstraint("CK_WebhookDeliveries_Status", "\"Status\" IN ('Sending', 'Delivered', 'Retrying', 'Failed', 'Skipped')");
                    table.ForeignKey(
                        name: "FK_WebhookDeliveries_Recordings_RecordingId",
                        column: x => x.RecordingId,
                        principalTable: "Recordings",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_WebhookDeliveries_Webhooks_WebhookId",
                        column: x => x.WebhookId,
                        principalTable: "Webhooks",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "WebhookNotices",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    WebhookId = table.Column<string>(type: "text", nullable: false),
                    Title = table.Column<string>(type: "text", nullable: false),
                    Text = table.Column<string>(type: "text", nullable: false),
                    CreatedAt = table.Column<long>(type: "bigint", nullable: false),
                    SeenAt = table.Column<long>(type: "bigint", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_WebhookNotices", x => x.Id);
                    table.ForeignKey(
                        name: "FK_WebhookNotices_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_WebhookNotices_Webhooks_WebhookId",
                        column: x => x.WebhookId,
                        principalTable: "Webhooks",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "WebhookAttempts",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    DeliveryId = table.Column<string>(type: "text", nullable: false),
                    Number = table.Column<int>(type: "integer", nullable: false),
                    At = table.Column<long>(type: "bigint", nullable: false),
                    Url = table.Column<string>(type: "text", nullable: false),
                    StatusCode = table.Column<int>(type: "integer", nullable: true),
                    Error = table.Column<string>(type: "text", nullable: true),
                    DurationMs = table.Column<long>(type: "bigint", nullable: false),
                    RequestHeaders = table.Column<string>(type: "text", nullable: false),
                    ResponseHeaders = table.Column<string>(type: "text", nullable: true),
                    ResponseBody = table.Column<string>(type: "text", nullable: true),
                    IsRedelivery = table.Column<bool>(type: "boolean", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_WebhookAttempts", x => x.Id);
                    table.ForeignKey(
                        name: "FK_WebhookAttempts_WebhookDeliveries_DeliveryId",
                        column: x => x.DeliveryId,
                        principalTable: "WebhookDeliveries",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.InsertData(
                table: "ServerSettings",
                columns: new[] { "Id", "AgentsEnabled" },
                values: new object[] { 1, true });

            migrationBuilder.CreateIndex(
                name: "IX_AgentActivity_ConnectionId",
                table: "AgentActivity",
                column: "ConnectionId");

            migrationBuilder.CreateIndex(
                name: "IX_AgentActivity_UserId_At",
                table: "AgentActivity",
                columns: new[] { "UserId", "At" });

            migrationBuilder.CreateIndex(
                name: "IX_AgentConnections_ClientId",
                table: "AgentConnections",
                column: "ClientId");

            migrationBuilder.CreateIndex(
                name: "IX_AgentConnections_UserId_RevokedAt",
                table: "AgentConnections",
                columns: new[] { "UserId", "RevokedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_AgentTokens_ConnectionId",
                table: "AgentTokens",
                column: "ConnectionId");

            migrationBuilder.CreateIndex(
                name: "IX_AgentTokens_Hash",
                table: "AgentTokens",
                column: "Hash",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_CleanTranscripts_State_QueuedAt",
                table: "CleanTranscripts",
                columns: new[] { "State", "QueuedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_CleanTranscripts_TriggerTermId",
                table: "CleanTranscripts",
                column: "TriggerTermId");

            migrationBuilder.CreateIndex(
                name: "IX_DeviceSessions_SecretHash",
                table: "DeviceSessions",
                column: "SecretHash",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_DeviceSessions_UserId",
                table: "DeviceSessions",
                column: "UserId");

            migrationBuilder.CreateIndex(
                name: "IX_DeviceSignInCodes_UserId",
                table: "DeviceSignInCodes",
                column: "UserId");

            migrationBuilder.CreateIndex(
                name: "IX_Invites_Email",
                table: "Invites",
                column: "Email");

            migrationBuilder.CreateIndex(
                name: "IX_Invites_InvitedByUserId",
                table: "Invites",
                column: "InvitedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_Invites_TokenHash",
                table: "Invites",
                column: "TokenHash",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Invites_UsedByUserId",
                table: "Invites",
                column: "UsedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_LlmSettings_DefaultTemplateId",
                table: "LlmSettings",
                column: "DefaultTemplateId");

            migrationBuilder.CreateIndex(
                name: "IX_OAuthCodes_ClientId",
                table: "OAuthCodes",
                column: "ClientId");

            migrationBuilder.CreateIndex(
                name: "IX_OAuthCodes_ConnectionId",
                table: "OAuthCodes",
                column: "ConnectionId");

            migrationBuilder.CreateIndex(
                name: "IX_OAuthCodes_ExpiresAt",
                table: "OAuthCodes",
                column: "ExpiresAt");

            migrationBuilder.CreateIndex(
                name: "IX_OAuthCodes_UserId",
                table: "OAuthCodes",
                column: "UserId");

            migrationBuilder.CreateIndex(
                name: "IX_OAuthRequests_ClientId",
                table: "OAuthRequests",
                column: "ClientId");

            migrationBuilder.CreateIndex(
                name: "IX_OAuthRequests_ExpiresAt",
                table: "OAuthRequests",
                column: "ExpiresAt");

            migrationBuilder.CreateIndex(
                name: "IX_Recordings_UserId_SourceKind_ExternalId",
                table: "Recordings",
                columns: new[] { "UserId", "SourceKind", "ExternalId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_RecordingSegments_HandSpeakerId",
                table: "RecordingSegments",
                column: "HandSpeakerId");

            migrationBuilder.CreateIndex(
                name: "IX_RecordingSegments_MachineSpeakerId",
                table: "RecordingSegments",
                column: "MachineSpeakerId");

            migrationBuilder.CreateIndex(
                name: "IX_RecordingShares_RecordingId_UserId",
                table: "RecordingShares",
                columns: new[] { "RecordingId", "UserId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_RecordingShares_UserId",
                table: "RecordingShares",
                column: "UserId");

            migrationBuilder.CreateIndex(
                name: "IX_Speakers_MergedIntoId",
                table: "Speakers",
                column: "MergedIntoId");

            migrationBuilder.CreateIndex(
                name: "IX_Speakers_RecordingId_Number",
                table: "Speakers",
                columns: new[] { "RecordingId", "Number" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Summaries_State_QueuedAt",
                table: "Summaries",
                columns: new[] { "State", "QueuedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_SummaryTemplates_BuiltInKey",
                table: "SummaryTemplates",
                column: "BuiltInKey",
                unique: true,
                filter: "\"BuiltInKey\" IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_SummaryTemplates_OwnerUserId",
                table: "SummaryTemplates",
                column: "OwnerUserId");

            migrationBuilder.Sql("CREATE UNIQUE INDEX \"IX_Users_Email\" ON \"Users\" (LOWER(\"Email\"));");

            migrationBuilder.CreateIndex(
                name: "IX_Users_SummaryTemplateId",
                table: "Users",
                column: "SummaryTemplateId");

            migrationBuilder.CreateIndex(
                name: "IX_VocabularyApplications_RecordingId",
                table: "VocabularyApplications",
                column: "RecordingId");

            migrationBuilder.CreateIndex(
                name: "IX_VocabularyHeardAs_Text",
                table: "VocabularyHeardAs",
                column: "Text");

            migrationBuilder.CreateIndex(
                name: "IX_VocabularyTerms_OwnerUserId",
                table: "VocabularyTerms",
                column: "OwnerUserId");

            migrationBuilder.CreateIndex(
                name: "IX_WebhookAttempts_DeliveryId",
                table: "WebhookAttempts",
                column: "DeliveryId");

            migrationBuilder.CreateIndex(
                name: "IX_WebhookDeliveries_RecordingId",
                table: "WebhookDeliveries",
                column: "RecordingId");

            migrationBuilder.CreateIndex(
                name: "IX_WebhookDeliveries_WebhookId_CreatedAt",
                table: "WebhookDeliveries",
                columns: new[] { "WebhookId", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_WebhookNotices_UserId_SeenAt",
                table: "WebhookNotices",
                columns: new[] { "UserId", "SeenAt" });

            migrationBuilder.CreateIndex(
                name: "IX_WebhookNotices_WebhookId",
                table: "WebhookNotices",
                column: "WebhookId");

            migrationBuilder.CreateIndex(
                name: "IX_Webhooks_OwnerId",
                table: "Webhooks",
                column: "OwnerId");

            migrationBuilder.AddForeignKey(
                name: "FK_AgentActivity_AgentConnections_ConnectionId",
                table: "AgentActivity",
                column: "ConnectionId",
                principalTable: "AgentConnections",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_AgentActivity_Users_UserId",
                table: "AgentActivity",
                column: "UserId",
                principalTable: "Users",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_AgentConnections_Users_UserId",
                table: "AgentConnections",
                column: "UserId",
                principalTable: "Users",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_CleanSegments_CleanTranscripts_RecordingId",
                table: "CleanSegments",
                column: "RecordingId",
                principalTable: "CleanTranscripts",
                principalColumn: "RecordingId",
                onDelete: ReferentialAction.Cascade);

            migrationBuilder.AddForeignKey(
                name: "FK_CleanTranscripts_Recordings_RecordingId",
                table: "CleanTranscripts",
                column: "RecordingId",
                principalTable: "Recordings",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_DeviceSessions_Users_UserId",
                table: "DeviceSessions",
                column: "UserId",
                principalTable: "Users",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_DeviceSignInCodes_Users_UserId",
                table: "DeviceSignInCodes",
                column: "UserId",
                principalTable: "Users",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_Invites_Users_InvitedByUserId",
                table: "Invites",
                column: "InvitedByUserId",
                principalTable: "Users",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_Invites_Users_UsedByUserId",
                table: "Invites",
                column: "UsedByUserId",
                principalTable: "Users",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_LlmSettings_SummaryTemplates_DefaultTemplateId",
                table: "LlmSettings",
                column: "DefaultTemplateId",
                principalTable: "SummaryTemplates",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);

            migrationBuilder.AddForeignKey(
                name: "FK_OAuthCodes_Users_UserId",
                table: "OAuthCodes",
                column: "UserId",
                principalTable: "Users",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_Recordings_Users_UserId",
                table: "Recordings",
                column: "UserId",
                principalTable: "Users",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_RecordingShares_Users_UserId",
                table: "RecordingShares",
                column: "UserId",
                principalTable: "Users",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_SummaryTemplates_Users_OwnerUserId",
                table: "SummaryTemplates",
                column: "OwnerUserId",
                principalTable: "Users",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_SummaryTemplates_Users_OwnerUserId",
                table: "SummaryTemplates");

            migrationBuilder.DropTable(
                name: "AgentActivity");

            migrationBuilder.DropTable(
                name: "AgentTokens");

            migrationBuilder.DropTable(
                name: "CleanSegments");

            migrationBuilder.DropTable(
                name: "DataProtectionKeys");

            migrationBuilder.DropTable(
                name: "DeviceSessions");

            migrationBuilder.DropTable(
                name: "DeviceSignInCodes");

            migrationBuilder.DropTable(
                name: "Invites");

            migrationBuilder.DropTable(
                name: "LlmSettings");

            migrationBuilder.DropTable(
                name: "OAuthCodes");

            migrationBuilder.DropTable(
                name: "OAuthRequests");

            migrationBuilder.DropTable(
                name: "RecordingSegments");

            migrationBuilder.DropTable(
                name: "RecordingShares");

            migrationBuilder.DropTable(
                name: "ServerSettings");

            migrationBuilder.DropTable(
                name: "SummaryParts");

            migrationBuilder.DropTable(
                name: "SummaryTemplateSections");

            migrationBuilder.DropTable(
                name: "SummaryVersions");

            migrationBuilder.DropTable(
                name: "VocabularyApplications");

            migrationBuilder.DropTable(
                name: "VocabularyHeardAs");

            migrationBuilder.DropTable(
                name: "WebhookAttempts");

            migrationBuilder.DropTable(
                name: "WebhookNotices");

            migrationBuilder.DropTable(
                name: "CleanTranscripts");

            migrationBuilder.DropTable(
                name: "AgentConnections");

            migrationBuilder.DropTable(
                name: "Speakers");

            migrationBuilder.DropTable(
                name: "Summaries");

            migrationBuilder.DropTable(
                name: "VocabularyTerms");

            migrationBuilder.DropTable(
                name: "WebhookDeliveries");

            migrationBuilder.DropTable(
                name: "OAuthClients");

            migrationBuilder.DropTable(
                name: "Recordings");

            migrationBuilder.DropTable(
                name: "Webhooks");

            migrationBuilder.DropTable(
                name: "Users");

            migrationBuilder.DropTable(
                name: "SummaryTemplates");
        }
    }
}
