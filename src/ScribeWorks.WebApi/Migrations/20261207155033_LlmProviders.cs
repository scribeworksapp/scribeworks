using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ScribeWorks.WebApi.Migrations
{
    /// <inheritdoc />
    public partial class LlmProviders : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "RunId",
                table: "SummaryVersions",
                type: "TEXT",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "OverrideModelId",
                table: "Summaries",
                type: "TEXT",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "OverrideProviderId",
                table: "Summaries",
                type: "TEXT",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "RetryAt",
                table: "Summaries",
                type: "INTEGER",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "WaitingForProviderId",
                table: "Summaries",
                type: "TEXT",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "DenyDataCollection",
                table: "LlmSettings",
                type: "INTEGER",
                nullable: false,
                defaultValue: true);

            migrationBuilder.AddColumn<long>(
                name: "RetryAt",
                table: "CleanTranscripts",
                type: "INTEGER",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "RunId",
                table: "CleanTranscripts",
                type: "TEXT",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "WaitingForProviderId",
                table: "CleanTranscripts",
                type: "TEXT",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "LlmCalls",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "TEXT", nullable: false),
                    RunId = table.Column<Guid>(type: "TEXT", nullable: false),
                    RecordingId = table.Column<Guid>(type: "TEXT", nullable: true),
                    Task = table.Column<string>(type: "TEXT", nullable: false),
                    Kind = table.Column<string>(type: "TEXT", nullable: false),
                    UserId = table.Column<Guid>(type: "TEXT", nullable: true),
                    ProviderId = table.Column<Guid>(type: "TEXT", nullable: false),
                    ModelId = table.Column<string>(type: "TEXT", nullable: false),
                    ProviderName = table.Column<string>(type: "TEXT", nullable: false),
                    ModelLabel = table.Column<string>(type: "TEXT", nullable: false),
                    Where = table.Column<string>(type: "TEXT", nullable: false),
                    InputTokens = table.Column<int>(type: "INTEGER", nullable: false),
                    OutputTokens = table.Column<int>(type: "INTEGER", nullable: false),
                    CostUsd = table.Column<decimal>(type: "TEXT", precision: 18, scale: 8, nullable: true),
                    CostSource = table.Column<string>(type: "TEXT", nullable: false),
                    ByFallback = table.Column<bool>(type: "INTEGER", nullable: false),
                    At = table.Column<long>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_LlmCalls", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "LlmProviders",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "TEXT", nullable: false),
                    Name = table.Column<string>(type: "TEXT", maxLength: 100, nullable: false),
                    Kind = table.Column<string>(type: "TEXT", nullable: false),
                    Where = table.Column<string>(type: "TEXT", nullable: false),
                    BaseUrl = table.Column<string>(type: "TEXT", nullable: false),
                    ProtectedApiKey = table.Column<string>(type: "TEXT", nullable: true),
                    KeyLast4 = table.Column<string>(type: "TEXT", nullable: true),
                    Status = table.Column<string>(type: "TEXT", nullable: false),
                    StatusSince = table.Column<long>(type: "INTEGER", nullable: false),
                    CreditLabel = table.Column<string>(type: "TEXT", nullable: true),
                    LimitLabel = table.Column<string>(type: "TEXT", nullable: true),
                    ServerLabel = table.Column<string>(type: "TEXT", nullable: true),
                    CheckedAt = table.Column<long>(type: "INTEGER", nullable: true),
                    DeletedAt = table.Column<long>(type: "INTEGER", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_LlmProviders", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "LlmModels",
                columns: table => new
                {
                    ProviderId = table.Column<Guid>(type: "TEXT", nullable: false),
                    ModelId = table.Column<string>(type: "TEXT", nullable: false),
                    Label = table.Column<string>(type: "TEXT", nullable: false),
                    ContextTokens = table.Column<int>(type: "INTEGER", nullable: false),
                    PriceInPerMillion = table.Column<decimal>(type: "TEXT", precision: 18, scale: 6, nullable: true),
                    PriceOutPerMillion = table.Column<decimal>(type: "TEXT", precision: 18, scale: 6, nullable: true),
                    SizeBytes = table.Column<long>(type: "INTEGER", nullable: true),
                    CanChat = table.Column<bool>(type: "INTEGER", nullable: false),
                    Enabled = table.Column<bool>(type: "INTEGER", nullable: false),
                    HasZdrHost = table.Column<bool>(type: "INTEGER", nullable: false),
                    LastSeenAt = table.Column<long>(type: "INTEGER", nullable: false),
                    GoneAt = table.Column<long>(type: "INTEGER", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_LlmModels", x => new { x.ProviderId, x.ModelId });
                    table.ForeignKey(
                        name: "FK_LlmModels_LlmProviders_ProviderId",
                        column: x => x.ProviderId,
                        principalTable: "LlmProviders",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "LlmTaskSettings",
                columns: table => new
                {
                    Task = table.Column<string>(type: "TEXT", nullable: false),
                    ProviderId = table.Column<Guid>(type: "TEXT", nullable: true),
                    ModelId = table.Column<string>(type: "TEXT", nullable: true),
                    FallbackProviderId = table.Column<Guid>(type: "TEXT", nullable: true),
                    FallbackModelId = table.Column<string>(type: "TEXT", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_LlmTaskSettings", x => x.Task);
                    table.ForeignKey(
                        name: "FK_LlmTaskSettings_LlmProviders_FallbackProviderId",
                        column: x => x.FallbackProviderId,
                        principalTable: "LlmProviders",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_LlmTaskSettings_LlmProviders_ProviderId",
                        column: x => x.ProviderId,
                        principalTable: "LlmProviders",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_LlmCalls_At",
                table: "LlmCalls",
                column: "At");

            migrationBuilder.CreateIndex(
                name: "IX_LlmCalls_RecordingId_RunId",
                table: "LlmCalls",
                columns: new[] { "RecordingId", "RunId" });

            migrationBuilder.CreateIndex(
                name: "IX_LlmTaskSettings_FallbackProviderId",
                table: "LlmTaskSettings",
                column: "FallbackProviderId");

            migrationBuilder.CreateIndex(
                name: "IX_LlmTaskSettings_ProviderId",
                table: "LlmTaskSettings",
                column: "ProviderId");

            // D15: SCR-3's saved endpoint becomes the Custom, Cloud provider "From setup" and the Default task's model.
            // The sealed key is copied as it is (same data-protection purpose). The old LlmSettings columns stay.
            migrationBuilder.Sql(
                """
                INSERT INTO "LlmProviders" ("Id","Name","Kind","Where","BaseUrl","ProtectedApiKey","KeyLast4","Status","StatusSince")
                SELECT '5C6A0001-6C1B-4F0E-9A3D-0A1B2C3D4E01','From setup','Custom','Cloud',"BaseUrl","ProtectedApiKey","KeyLast4",'Working',(CAST(strftime('%s','now') AS INTEGER) * 10000000 + 621355968000000000)
                FROM "LlmSettings" WHERE "Id" = 1 AND "BaseUrl" IS NOT NULL AND trim("BaseUrl") <> '';
                """);

            migrationBuilder.Sql(
                """
                INSERT INTO "LlmModels" ("ProviderId","ModelId","Label","ContextTokens","CanChat","Enabled","HasZdrHost","LastSeenAt")
                SELECT '5C6A0001-6C1B-4F0E-9A3D-0A1B2C3D4E01',trim("Model"),trim("Model"),COALESCE("ContextTokens",8192),1,1,0,(CAST(strftime('%s','now') AS INTEGER) * 10000000 + 621355968000000000)
                FROM "LlmSettings" WHERE "Id" = 1 AND "BaseUrl" IS NOT NULL AND trim("BaseUrl") <> '' AND "Model" IS NOT NULL AND trim("Model") <> '';
                """);

            migrationBuilder.Sql(
                """
                INSERT INTO "LlmTaskSettings" ("Task","ProviderId","ModelId")
                SELECT 'Default',CASE WHEN "Model" IS NOT NULL AND trim("Model") <> '' THEN '5C6A0001-6C1B-4F0E-9A3D-0A1B2C3D4E01' END,NULLIF(trim("Model"),'')
                FROM "LlmSettings" WHERE "Id" = 1 AND "BaseUrl" IS NOT NULL AND trim("BaseUrl") <> '';
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "LlmCalls");

            migrationBuilder.DropTable(
                name: "LlmModels");

            migrationBuilder.DropTable(
                name: "LlmTaskSettings");

            migrationBuilder.DropTable(
                name: "LlmProviders");

            migrationBuilder.DropColumn(
                name: "RunId",
                table: "SummaryVersions");

            migrationBuilder.DropColumn(
                name: "OverrideModelId",
                table: "Summaries");

            migrationBuilder.DropColumn(
                name: "OverrideProviderId",
                table: "Summaries");

            migrationBuilder.DropColumn(
                name: "RetryAt",
                table: "Summaries");

            migrationBuilder.DropColumn(
                name: "WaitingForProviderId",
                table: "Summaries");

            migrationBuilder.DropColumn(
                name: "DenyDataCollection",
                table: "LlmSettings");

            migrationBuilder.DropColumn(
                name: "RetryAt",
                table: "CleanTranscripts");

            migrationBuilder.DropColumn(
                name: "RunId",
                table: "CleanTranscripts");

            migrationBuilder.DropColumn(
                name: "WaitingForProviderId",
                table: "CleanTranscripts");
        }
    }
}
