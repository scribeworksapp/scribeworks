using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ScribeWorks.WebApi.Migrations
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
                type: "INTEGER",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "ImproveTranscriptionChangedAt",
                table: "ServerSettings",
                type: "INTEGER",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "ImproveTranscriptionEnabled",
                table: "ServerSettings",
                type: "INTEGER",
                nullable: false,
                defaultValue: true);

            migrationBuilder.CreateTable(
                name: "TranscriptionRuns",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "TEXT", nullable: false),
                    RecordingId = table.Column<Guid>(type: "TEXT", nullable: false),
                    CreatedAt = table.Column<long>(type: "INTEGER", nullable: false),
                    Source = table.Column<string>(type: "TEXT", maxLength: 20, nullable: false),
                    Engine = table.Column<string>(type: "TEXT", nullable: true),
                    PhoneName = table.Column<string>(type: "TEXT", nullable: true),
                    ModelFileVersion = table.Column<string>(type: "TEXT", maxLength: 100, nullable: true),
                    AppVersion = table.Column<string>(type: "TEXT", maxLength: 100, nullable: true),
                    OsVersion = table.Column<string>(type: "TEXT", maxLength: 100, nullable: true),
                    FinishedAt = table.Column<long>(type: "INTEGER", nullable: true),
                    TranscribingMs = table.Column<long>(type: "INTEGER", nullable: true),
                    HeatPauses = table.Column<int>(type: "INTEGER", nullable: true),
                    BatteryPauses = table.Column<int>(type: "INTEGER", nullable: true),
                    VocabularyHints = table.Column<bool>(type: "INTEGER", nullable: true)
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
                    Id = table.Column<Guid>(type: "TEXT", nullable: false),
                    RecordingId = table.Column<Guid>(type: "TEXT", nullable: false),
                    UserId = table.Column<Guid>(type: "TEXT", nullable: false),
                    At = table.Column<long>(type: "INTEGER", nullable: false),
                    SegmentIndex = table.Column<int>(type: "INTEGER", nullable: false),
                    StartMs = table.Column<long>(type: "INTEGER", nullable: false),
                    EndMs = table.Column<long>(type: "INTEGER", nullable: false),
                    CharStart = table.Column<int>(type: "INTEGER", nullable: false),
                    RawBefore = table.Column<string>(type: "TEXT", nullable: false),
                    RawAfter = table.Column<string>(type: "TEXT", nullable: false),
                    CleanBefore = table.Column<string>(type: "TEXT", nullable: true),
                    CleanAfter = table.Column<string>(type: "TEXT", nullable: true),
                    CleanCharStart = table.Column<int>(type: "INTEGER", nullable: true),
                    Kind = table.Column<string>(type: "TEXT", maxLength: 20, nullable: false),
                    UndoesId = table.Column<Guid>(type: "TEXT", nullable: true),
                    TranscriptionRunId = table.Column<Guid>(type: "TEXT", nullable: false),
                    CleanupMode = table.Column<string>(type: "TEXT", maxLength: 20, nullable: true),
                    CleanupModel = table.Column<string>(type: "TEXT", nullable: true),
                    Language = table.Column<string>(type: "TEXT", maxLength: 8, nullable: true),
                    LineSnapshot = table.Column<string>(type: "TEXT", nullable: true),
                    State = table.Column<string>(type: "TEXT", maxLength: 20, nullable: false),
                    WholeLine = table.Column<bool>(type: "INTEGER", nullable: false),
                    RemovedLineJson = table.Column<string>(type: "TEXT", nullable: true)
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
