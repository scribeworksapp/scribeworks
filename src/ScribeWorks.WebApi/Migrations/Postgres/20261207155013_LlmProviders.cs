using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ScribeWorks.WebApi.Migrations.Postgres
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
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "OverrideModelId",
                table: "Summaries",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "OverrideProviderId",
                table: "Summaries",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "RetryAt",
                table: "Summaries",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "WaitingForProviderId",
                table: "Summaries",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "DenyDataCollection",
                table: "LlmSettings",
                type: "boolean",
                nullable: false,
                defaultValue: true);

            migrationBuilder.AddColumn<long>(
                name: "RetryAt",
                table: "CleanTranscripts",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "RunId",
                table: "CleanTranscripts",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "WaitingForProviderId",
                table: "CleanTranscripts",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "LlmCalls",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    RunId = table.Column<Guid>(type: "uuid", nullable: false),
                    RecordingId = table.Column<Guid>(type: "uuid", nullable: true),
                    Task = table.Column<string>(type: "text", nullable: false),
                    Kind = table.Column<string>(type: "text", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: true),
                    ProviderId = table.Column<Guid>(type: "uuid", nullable: false),
                    ModelId = table.Column<string>(type: "text", nullable: false),
                    ProviderName = table.Column<string>(type: "text", nullable: false),
                    ModelLabel = table.Column<string>(type: "text", nullable: false),
                    Where = table.Column<string>(type: "text", nullable: false),
                    InputTokens = table.Column<int>(type: "integer", nullable: false),
                    OutputTokens = table.Column<int>(type: "integer", nullable: false),
                    CostUsd = table.Column<decimal>(type: "numeric(18,8)", precision: 18, scale: 8, nullable: true),
                    CostSource = table.Column<string>(type: "text", nullable: false),
                    ByFallback = table.Column<bool>(type: "boolean", nullable: false),
                    At = table.Column<long>(type: "bigint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_LlmCalls", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "LlmProviders",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    Name = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    Kind = table.Column<string>(type: "text", nullable: false),
                    Where = table.Column<string>(type: "text", nullable: false),
                    BaseUrl = table.Column<string>(type: "text", nullable: false),
                    ProtectedApiKey = table.Column<string>(type: "text", nullable: true),
                    KeyLast4 = table.Column<string>(type: "text", nullable: true),
                    Status = table.Column<string>(type: "text", nullable: false),
                    StatusSince = table.Column<long>(type: "bigint", nullable: false),
                    CreditLabel = table.Column<string>(type: "text", nullable: true),
                    LimitLabel = table.Column<string>(type: "text", nullable: true),
                    ServerLabel = table.Column<string>(type: "text", nullable: true),
                    CheckedAt = table.Column<long>(type: "bigint", nullable: true),
                    DeletedAt = table.Column<long>(type: "bigint", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_LlmProviders", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "LlmModels",
                columns: table => new
                {
                    ProviderId = table.Column<Guid>(type: "uuid", nullable: false),
                    ModelId = table.Column<string>(type: "text", nullable: false),
                    Label = table.Column<string>(type: "text", nullable: false),
                    ContextTokens = table.Column<int>(type: "integer", nullable: false),
                    PriceInPerMillion = table.Column<decimal>(type: "numeric(18,6)", precision: 18, scale: 6, nullable: true),
                    PriceOutPerMillion = table.Column<decimal>(type: "numeric(18,6)", precision: 18, scale: 6, nullable: true),
                    SizeBytes = table.Column<long>(type: "bigint", nullable: true),
                    CanChat = table.Column<bool>(type: "boolean", nullable: false),
                    Enabled = table.Column<bool>(type: "boolean", nullable: false),
                    HasZdrHost = table.Column<bool>(type: "boolean", nullable: false),
                    LastSeenAt = table.Column<long>(type: "bigint", nullable: false),
                    GoneAt = table.Column<long>(type: "bigint", nullable: true)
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
                    Task = table.Column<string>(type: "text", nullable: false),
                    ProviderId = table.Column<Guid>(type: "uuid", nullable: true),
                    ModelId = table.Column<string>(type: "text", nullable: true),
                    FallbackProviderId = table.Column<Guid>(type: "uuid", nullable: true),
                    FallbackModelId = table.Column<string>(type: "text", nullable: true)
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
                SELECT '5c6a0001-6c1b-4f0e-9a3d-0a1b2c3d4e01'::uuid,'From setup','Custom','Cloud',"BaseUrl","ProtectedApiKey","KeyLast4",'Working',((extract(epoch from now())::bigint) * 10000000 + 621355968000000000)
                FROM "LlmSettings" WHERE "Id" = 1 AND "BaseUrl" IS NOT NULL AND trim("BaseUrl") <> '';
                """);

            migrationBuilder.Sql(
                """
                INSERT INTO "LlmModels" ("ProviderId","ModelId","Label","ContextTokens","CanChat","Enabled","HasZdrHost","LastSeenAt")
                SELECT '5c6a0001-6c1b-4f0e-9a3d-0a1b2c3d4e01'::uuid,trim("Model"),trim("Model"),COALESCE("ContextTokens",8192),true,true,false,((extract(epoch from now())::bigint) * 10000000 + 621355968000000000)
                FROM "LlmSettings" WHERE "Id" = 1 AND "BaseUrl" IS NOT NULL AND trim("BaseUrl") <> '' AND "Model" IS NOT NULL AND trim("Model") <> '';
                """);

            migrationBuilder.Sql(
                """
                INSERT INTO "LlmTaskSettings" ("Task","ProviderId","ModelId")
                SELECT 'Default',CASE WHEN "Model" IS NOT NULL AND trim("Model") <> '' THEN '5c6a0001-6c1b-4f0e-9a3d-0a1b2c3d4e01'::uuid END,NULLIF(trim("Model"),'')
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
