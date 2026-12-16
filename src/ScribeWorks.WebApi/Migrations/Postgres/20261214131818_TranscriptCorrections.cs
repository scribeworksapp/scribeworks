using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ScribeWorks.WebApi.Migrations.Postgres
{
    /// <inheritdoc />
    public partial class TranscriptCorrections : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<long>(
                name: "ImproveTranscriptionSince",
                table: "Users",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "ImproveTranscriptionChangedAt",
                table: "ServerSettings",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "ImproveTranscriptionEnabled",
                table: "ServerSettings",
                type: "boolean",
                nullable: false,
                defaultValue: true);

            migrationBuilder.CreateTable(
                name: "TranscriptionRuns",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    RecordingId = table.Column<Guid>(type: "uuid", nullable: false),
                    CreatedAt = table.Column<long>(type: "bigint", nullable: false),
                    Source = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    Engine = table.Column<string>(type: "text", nullable: true),
                    PhoneName = table.Column<string>(type: "text", nullable: true),
                    ModelFileVersion = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: true),
                    AppVersion = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: true),
                    OsVersion = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: true),
                    FinishedAt = table.Column<long>(type: "bigint", nullable: true),
                    TranscribingMs = table.Column<long>(type: "bigint", nullable: true),
                    HeatPauses = table.Column<int>(type: "integer", nullable: true),
                    BatteryPauses = table.Column<int>(type: "integer", nullable: true),
                    VocabularyHints = table.Column<bool>(type: "boolean", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TranscriptionRuns", x => x.Id);
                    table.ForeignKey(
                        name: "FK_TranscriptionRuns_Recordings_RecordingId",
                        column: x => x.RecordingId,
                        principalTable: "Recordings",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            // One backfill run per recording that was there before runs were kept. Its Id is the recording's Id: unique, and it needs
            // no random id in SQL. CreatedAt is when the phone transcribed it, else when it was uploaded.
            migrationBuilder.Sql("""
                INSERT INTO "TranscriptionRuns" ("Id", "RecordingId", "CreatedAt", "Source", "Engine", "PhoneName")
                SELECT "Id", "Id", COALESCE("TranscribedAt", "UploadedAt"), 'Backfill', "Engine", "PhoneName" FROM "Recordings";
                """);

            migrationBuilder.CreateTable(
                name: "TranscriptCorrections",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    RecordingId = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    At = table.Column<long>(type: "bigint", nullable: false),
                    SegmentIndex = table.Column<int>(type: "integer", nullable: false),
                    StartMs = table.Column<long>(type: "bigint", nullable: false),
                    EndMs = table.Column<long>(type: "bigint", nullable: false),
                    CharStart = table.Column<int>(type: "integer", nullable: false),
                    RawBefore = table.Column<string>(type: "text", nullable: false),
                    RawAfter = table.Column<string>(type: "text", nullable: false),
                    CleanBefore = table.Column<string>(type: "text", nullable: true),
                    CleanAfter = table.Column<string>(type: "text", nullable: true),
                    CleanCharStart = table.Column<int>(type: "integer", nullable: true),
                    Kind = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    UndoesId = table.Column<Guid>(type: "uuid", nullable: true),
                    TranscriptionRunId = table.Column<Guid>(type: "uuid", nullable: false),
                    CleanupMode = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: true),
                    CleanupModel = table.Column<string>(type: "text", nullable: true),
                    Language = table.Column<string>(type: "character varying(8)", maxLength: 8, nullable: true),
                    LineSnapshot = table.Column<string>(type: "text", nullable: true),
                    State = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    WholeLine = table.Column<bool>(type: "boolean", nullable: false),
                    RemovedLineJson = table.Column<string>(type: "text", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TranscriptCorrections", x => x.Id);
                    table.ForeignKey(
                        name: "FK_TranscriptCorrections_Recordings_RecordingId",
                        column: x => x.RecordingId,
                        principalTable: "Recordings",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_TranscriptCorrections_TranscriptionRuns_TranscriptionRunId",
                        column: x => x.TranscriptionRunId,
                        principalTable: "TranscriptionRuns",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_TranscriptCorrections_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.UpdateData(
                table: "ServerSettings",
                keyColumn: "Id",
                keyValue: 1,
                columns: new[] { "ImproveTranscriptionChangedAt", "ImproveTranscriptionEnabled" },
                values: new object[] { null, true });

            migrationBuilder.CreateIndex(
                name: "IX_TranscriptCorrections_At",
                table: "TranscriptCorrections",
                column: "At");

            migrationBuilder.CreateIndex(
                name: "IX_TranscriptCorrections_RecordingId_SegmentIndex_At",
                table: "TranscriptCorrections",
                columns: new[] { "RecordingId", "SegmentIndex", "At" });

            migrationBuilder.CreateIndex(
                name: "IX_TranscriptCorrections_TranscriptionRunId",
                table: "TranscriptCorrections",
                column: "TranscriptionRunId");

            migrationBuilder.CreateIndex(
                name: "IX_TranscriptCorrections_UserId",
                table: "TranscriptCorrections",
                column: "UserId");

            migrationBuilder.CreateIndex(
                name: "IX_TranscriptionRuns_RecordingId_CreatedAt",
                table: "TranscriptionRuns",
                columns: new[] { "RecordingId", "CreatedAt" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "TranscriptCorrections");

            migrationBuilder.DropTable(
                name: "TranscriptionRuns");

            migrationBuilder.DropColumn(
                name: "ImproveTranscriptionSince",
                table: "Users");

            migrationBuilder.DropColumn(
                name: "ImproveTranscriptionChangedAt",
                table: "ServerSettings");

            migrationBuilder.DropColumn(
                name: "ImproveTranscriptionEnabled",
                table: "ServerSettings");
        }
    }
}
