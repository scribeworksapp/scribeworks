using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ScribeWorks.WebApi.Migrations
{
    /// <inheritdoc />
    public partial class Cleanup : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "CleanupAuto",
                table: "Users",
                type: "INTEGER",
                nullable: false,
                defaultValue: true);

            migrationBuilder.AddColumn<string>(
                name: "CleanupDefaultMode",
                table: "Users",
                type: "TEXT",
                nullable: false,
                defaultValue: "Light");

            migrationBuilder.AddColumn<string>(
                name: "CleanupOpenIn",
                table: "Users",
                type: "TEXT",
                nullable: false,
                defaultValue: "Clean");

            migrationBuilder.CreateTable(
                name: "CleanTranscripts",
                columns: table => new
                {
                    RecordingId = table.Column<Guid>(type: "TEXT", nullable: false),
                    State = table.Column<string>(type: "TEXT", nullable: false),
                    Mode = table.Column<string>(type: "TEXT", nullable: true),
                    RequestedMode = table.Column<string>(type: "TEXT", nullable: false),
                    Reason = table.Column<string>(type: "TEXT", nullable: false),
                    RequestedByUserId = table.Column<Guid>(type: "TEXT", nullable: true),
                    TriggerTermId = table.Column<Guid>(type: "TEXT", nullable: true),
                    PartsDone = table.Column<int>(type: "INTEGER", nullable: false),
                    PartsTotal = table.Column<int>(type: "INTEGER", nullable: false),
                    FailedPartsJson = table.Column<string>(type: "TEXT", nullable: false),
                    FailureKind = table.Column<string>(type: "TEXT", nullable: true),
                    QueuedAt = table.Column<long>(type: "INTEGER", nullable: false),
                    StartedAt = table.Column<long>(type: "INTEGER", nullable: true),
                    RerunRequested = table.Column<bool>(type: "INTEGER", nullable: false),
                    CleanedAt = table.Column<long>(type: "INTEGER", nullable: true),
                    ModelName = table.Column<string>(type: "TEXT", nullable: true),
                    RemovedWords = table.Column<int>(type: "INTEGER", nullable: false),
                    Rewrites = table.Column<int>(type: "INTEGER", nullable: false),
                    VocabularyFixes = table.Column<int>(type: "INTEGER", nullable: false),
                    KeptRawCount = table.Column<int>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CleanTranscripts", x => x.RecordingId);
                    table.ForeignKey(
                        name: "FK_CleanTranscripts_Recordings_RecordingId",
                        column: x => x.RecordingId,
                        principalTable: "Recordings",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "VocabularyTerms",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "TEXT", nullable: false),
                    OwnerUserId = table.Column<Guid>(type: "TEXT", nullable: true),
                    WriteAs = table.Column<string>(type: "TEXT", nullable: false),
                    Note = table.Column<string>(type: "TEXT", nullable: true),
                    Source = table.Column<string>(type: "TEXT", nullable: false),
                    AddedByUserId = table.Column<Guid>(type: "TEXT", nullable: false),
                    AddedAt = table.Column<long>(type: "INTEGER", nullable: false)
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
                name: "CleanSegments",
                columns: table => new
                {
                    RecordingId = table.Column<Guid>(type: "TEXT", nullable: false),
                    Index = table.Column<int>(type: "INTEGER", nullable: false),
                    Text = table.Column<string>(type: "TEXT", nullable: false),
                    ParagraphStart = table.Column<bool>(type: "INTEGER", nullable: false),
                    KeptRaw = table.Column<bool>(type: "INTEGER", nullable: false),
                    FixesJson = table.Column<string>(type: "TEXT", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CleanSegments", x => new { x.RecordingId, x.Index });
                    table.ForeignKey(
                        name: "FK_CleanSegments_CleanTranscripts_RecordingId",
                        column: x => x.RecordingId,
                        principalTable: "CleanTranscripts",
                        principalColumn: "RecordingId",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "VocabularyApplications",
                columns: table => new
                {
                    TermId = table.Column<Guid>(type: "TEXT", nullable: false),
                    RecordingId = table.Column<Guid>(type: "TEXT", nullable: false),
                    Count = table.Column<int>(type: "INTEGER", nullable: false),
                    LastAppliedAt = table.Column<long>(type: "INTEGER", nullable: false)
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
                    TermId = table.Column<Guid>(type: "TEXT", nullable: false),
                    Text = table.Column<string>(type: "TEXT", nullable: false),
                    AddedAt = table.Column<long>(type: "INTEGER", nullable: false)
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

            migrationBuilder.CreateIndex(
                name: "IX_CleanTranscripts_State_QueuedAt",
                table: "CleanTranscripts",
                columns: new[] { "State", "QueuedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_CleanTranscripts_TriggerTermId",
                table: "CleanTranscripts",
                column: "TriggerTermId");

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
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "CleanSegments");

            migrationBuilder.DropTable(
                name: "VocabularyApplications");

            migrationBuilder.DropTable(
                name: "VocabularyHeardAs");

            migrationBuilder.DropTable(
                name: "CleanTranscripts");

            migrationBuilder.DropTable(
                name: "VocabularyTerms");

            migrationBuilder.DropColumn(
                name: "CleanupAuto",
                table: "Users");

            migrationBuilder.DropColumn(
                name: "CleanupDefaultMode",
                table: "Users");

            migrationBuilder.DropColumn(
                name: "CleanupOpenIn",
                table: "Users");
        }
    }
}
