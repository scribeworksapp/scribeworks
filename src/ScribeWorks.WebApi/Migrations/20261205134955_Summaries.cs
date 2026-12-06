using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ScribeWorks.WebApi.Migrations
{
    /// <inheritdoc />
    public partial class Summaries : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "SummaryMode",
                table: "Users",
                type: "TEXT",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "SummaryTemplateId",
                table: "Users",
                type: "TEXT",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "Summaries",
                columns: table => new
                {
                    RecordingId = table.Column<Guid>(type: "TEXT", nullable: false),
                    State = table.Column<string>(type: "TEXT", nullable: false),
                    Reason = table.Column<string>(type: "TEXT", nullable: false),
                    RequestedTemplateId = table.Column<Guid>(type: "TEXT", nullable: true),
                    QueuedAt = table.Column<long>(type: "INTEGER", nullable: false),
                    Position = table.Column<int>(type: "INTEGER", nullable: true),
                    StartedAt = table.Column<long>(type: "INTEGER", nullable: true),
                    UpdatedAt = table.Column<long>(type: "INTEGER", nullable: false),
                    CurrentVersionNumber = table.Column<int>(type: "INTEGER", nullable: true),
                    LatestVersionNumber = table.Column<int>(type: "INTEGER", nullable: false),
                    TemplateId = table.Column<Guid>(type: "TEXT", nullable: true),
                    TemplateName = table.Column<string>(type: "TEXT", nullable: true),
                    TemplateVersion = table.Column<int>(type: "INTEGER", nullable: true),
                    Detected = table.Column<bool>(type: "INTEGER", nullable: false),
                    NotSure = table.Column<bool>(type: "INTEGER", nullable: false),
                    DetectConfidence = table.Column<int>(type: "INTEGER", nullable: true),
                    RunnerUpTemplateId = table.Column<Guid>(type: "TEXT", nullable: true),
                    RunnerUpTemplateName = table.Column<string>(type: "TEXT", nullable: true),
                    RunnerUpConfidence = table.Column<int>(type: "INTEGER", nullable: true),
                    SampleFromMs = table.Column<long>(type: "INTEGER", nullable: true),
                    SampleToMs = table.Column<long>(type: "INTEGER", nullable: true),
                    PartsDone = table.Column<int>(type: "INTEGER", nullable: false),
                    PartsTotal = table.Column<int>(type: "INTEGER", nullable: false),
                    Error = table.Column<string>(type: "TEXT", nullable: true)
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
                name: "SummaryTemplates",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "TEXT", nullable: false),
                    Scope = table.Column<string>(type: "TEXT", nullable: false),
                    OwnerUserId = table.Column<Guid>(type: "TEXT", nullable: true),
                    BuiltInKey = table.Column<string>(type: "TEXT", nullable: true),
                    BuiltInContentVersion = table.Column<int>(type: "INTEGER", nullable: false),
                    Name = table.Column<string>(type: "TEXT", maxLength: 80, nullable: false),
                    WhenToUse = table.Column<string>(type: "TEXT", nullable: false),
                    Instructions = table.Column<string>(type: "TEXT", nullable: false),
                    InDetect = table.Column<bool>(type: "INTEGER", nullable: false),
                    Version = table.Column<int>(type: "INTEGER", nullable: false),
                    Changed = table.Column<bool>(type: "INTEGER", nullable: false),
                    SortOrder = table.Column<int>(type: "INTEGER", nullable: false),
                    CreatedAt = table.Column<long>(type: "INTEGER", nullable: false),
                    UpdatedAt = table.Column<long>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SummaryTemplates", x => x.Id);
                    table.CheckConstraint("CK_SummaryTemplates_Name_Length", "length(\"Name\") <= 80");
                    table.ForeignKey(
                        name: "FK_SummaryTemplates_Users_OwnerUserId",
                        column: x => x.OwnerUserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "SummaryParts",
                columns: table => new
                {
                    RecordingId = table.Column<Guid>(type: "TEXT", nullable: false),
                    Index = table.Column<int>(type: "INTEGER", nullable: false),
                    FirstSegmentIndex = table.Column<int>(type: "INTEGER", nullable: false),
                    LastSegmentIndex = table.Column<int>(type: "INTEGER", nullable: false),
                    Notes = table.Column<string>(type: "TEXT", nullable: false),
                    CreatedAt = table.Column<long>(type: "INTEGER", nullable: false)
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
                    RecordingId = table.Column<Guid>(type: "TEXT", nullable: false),
                    Number = table.Column<int>(type: "INTEGER", nullable: false),
                    Markdown = table.Column<string>(type: "TEXT", nullable: false),
                    Kind = table.Column<string>(type: "TEXT", nullable: false),
                    TemplateId = table.Column<Guid>(type: "TEXT", nullable: true),
                    TemplateName = table.Column<string>(type: "TEXT", nullable: true),
                    TemplateVersion = table.Column<int>(type: "INTEGER", nullable: true),
                    Detected = table.Column<bool>(type: "INTEGER", nullable: false),
                    Model = table.Column<string>(type: "TEXT", nullable: true),
                    Host = table.Column<string>(type: "TEXT", nullable: true),
                    Parts = table.Column<int>(type: "INTEGER", nullable: false),
                    ByUserId = table.Column<Guid>(type: "TEXT", nullable: true),
                    MadeAt = table.Column<long>(type: "INTEGER", nullable: false)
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
                name: "LlmSettings",
                columns: table => new
                {
                    Id = table.Column<int>(type: "INTEGER", nullable: false),
                    BaseUrl = table.Column<string>(type: "TEXT", nullable: true),
                    ProtectedApiKey = table.Column<string>(type: "TEXT", nullable: true),
                    KeyLast4 = table.Column<string>(type: "TEXT", nullable: true),
                    Model = table.Column<string>(type: "TEXT", nullable: true),
                    ContextTokens = table.Column<int>(type: "INTEGER", nullable: true),
                    AutoSummarise = table.Column<bool>(type: "INTEGER", nullable: false),
                    DefaultMode = table.Column<string>(type: "TEXT", nullable: false),
                    DefaultTemplateId = table.Column<Guid>(type: "TEXT", nullable: true),
                    BackfillRunning = table.Column<bool>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_LlmSettings", x => x.Id);
                    table.CheckConstraint("CK_LlmSettings_Single", "\"Id\" = 1");
                    table.ForeignKey(
                        name: "FK_LlmSettings_SummaryTemplates_DefaultTemplateId",
                        column: x => x.DefaultTemplateId,
                        principalTable: "SummaryTemplates",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                });

            migrationBuilder.CreateTable(
                name: "SummaryTemplateSections",
                columns: table => new
                {
                    TemplateId = table.Column<Guid>(type: "TEXT", nullable: false),
                    Position = table.Column<int>(type: "INTEGER", nullable: false),
                    Heading = table.Column<string>(type: "TEXT", nullable: false),
                    Instruction = table.Column<string>(type: "TEXT", nullable: false)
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

            migrationBuilder.CreateIndex(
                name: "IX_Users_SummaryTemplateId",
                table: "Users",
                column: "SummaryTemplateId");

            migrationBuilder.CreateIndex(
                name: "IX_LlmSettings_DefaultTemplateId",
                table: "LlmSettings",
                column: "DefaultTemplateId");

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

            migrationBuilder.AddForeignKey(
                name: "FK_Users_SummaryTemplates_SummaryTemplateId",
                table: "Users",
                column: "SummaryTemplateId",
                principalTable: "SummaryTemplates",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Users_SummaryTemplates_SummaryTemplateId",
                table: "Users");

            migrationBuilder.DropTable(
                name: "LlmSettings");

            migrationBuilder.DropTable(
                name: "SummaryParts");

            migrationBuilder.DropTable(
                name: "SummaryTemplateSections");

            migrationBuilder.DropTable(
                name: "SummaryVersions");

            migrationBuilder.DropTable(
                name: "SummaryTemplates");

            migrationBuilder.DropTable(
                name: "Summaries");

            migrationBuilder.DropIndex(
                name: "IX_Users_SummaryTemplateId",
                table: "Users");

            migrationBuilder.DropColumn(
                name: "SummaryMode",
                table: "Users");

            migrationBuilder.DropColumn(
                name: "SummaryTemplateId",
                table: "Users");
        }
    }
}
