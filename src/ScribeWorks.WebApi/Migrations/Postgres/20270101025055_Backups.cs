using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ScribeWorks.WebApi.Migrations.Postgres
{
    /// <inheritdoc />
    public partial class Backups : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "BackupRuns",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    TriggerKind = table.Column<string>(type: "text", nullable: false),
                    State = table.Column<string>(type: "text", nullable: false),
                    ScheduledFor = table.Column<long>(type: "bigint", nullable: true),
                    StartedAt = table.Column<long>(type: "bigint", nullable: false),
                    FinishedAt = table.Column<long>(type: "bigint", nullable: true),
                    RequestedBy = table.Column<string>(type: "text", nullable: true),
                    PassphraseGeneration = table.Column<int>(type: "integer", nullable: false),
                    DatabaseObjectKey = table.Column<string>(type: "text", nullable: true),
                    DatabaseBytes = table.Column<long>(type: "bigint", nullable: true),
                    FilesCopied = table.Column<int>(type: "integer", nullable: true),
                    FilesBytes = table.Column<long>(type: "bigint", nullable: true),
                    FilesMissing = table.Column<int>(type: "integer", nullable: true),
                    Error = table.Column<string>(type: "text", nullable: true),
                    PrunedAt = table.Column<long>(type: "bigint", nullable: true),
                    Host = table.Column<string>(type: "text", nullable: false),
                    DestinationId = table.Column<string>(type: "text", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_BackupRuns", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "BackupSettings",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false),
                    Enabled = table.Column<bool>(type: "boolean", nullable: false),
                    Provider = table.Column<string>(type: "text", nullable: false),
                    Bucket = table.Column<string>(type: "text", nullable: true),
                    Region = table.Column<string>(type: "text", nullable: true),
                    EndpointUrl = table.Column<string>(type: "text", nullable: true),
                    Prefix = table.Column<string>(type: "text", nullable: true),
                    ForcePathStyle = table.Column<bool>(type: "boolean", nullable: false),
                    AccessKeyId = table.Column<string>(type: "text", nullable: true),
                    SealedSecretKey = table.Column<string>(type: "text", nullable: true),
                    FolderPath = table.Column<string>(type: "text", nullable: true),
                    Cron = table.Column<string>(type: "text", nullable: false),
                    KeepCount = table.Column<int>(type: "integer", nullable: false),
                    IncludeAudio = table.Column<bool>(type: "boolean", nullable: false),
                    SealedPassphrase = table.Column<string>(type: "text", nullable: false),
                    PassphraseGeneration = table.Column<int>(type: "integer", nullable: false),
                    UpdatedAt = table.Column<long>(type: "bigint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_BackupSettings", x => x.Id);
                    table.CheckConstraint("CK_BackupSettings_OneRow", "\"Id\" = 1");
                });

            migrationBuilder.CreateIndex(
                name: "IX_BackupRuns_Occurrence",
                table: "BackupRuns",
                column: "ScheduledFor",
                unique: true,
                filter: "\"ScheduledFor\" IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_BackupRuns_OneQueued",
                table: "BackupRuns",
                column: "State",
                unique: true,
                filter: "\"State\" = 'Queued'");

            migrationBuilder.CreateIndex(
                name: "IX_BackupRuns_OneRunning",
                table: "BackupRuns",
                column: "State",
                unique: true,
                filter: "\"State\" = 'Running'");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "BackupRuns");

            migrationBuilder.DropTable(
                name: "BackupSettings");
        }
    }
}
