using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ScribeWorks.WebApi.Migrations
{
    /// <inheritdoc />
    public partial class ServerTranscription : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "CloudSpeechAllowed",
                table: "ServerSettings",
                type: "INTEGER",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<long>(
                name: "CloudSpeechChangedAt",
                table: "ServerSettings",
                type: "INTEGER",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "ServerTranscriptionChangedAt",
                table: "ServerSettings",
                type: "INTEGER",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "ServerTranscriptionEnabled",
                table: "ServerSettings",
                type: "INTEGER",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<int>(
                name: "TranscribeAttempts",
                table: "Recordings",
                type: "INTEGER",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<string>(
                name: "TranscribeClaimedBy",
                table: "Recordings",
                type: "TEXT",
                maxLength: 100,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "TranscribeError",
                table: "Recordings",
                type: "TEXT",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "TranscribeLeaseUntil",
                table: "Recordings",
                type: "INTEGER",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "TranscribeModel",
                table: "Recordings",
                type: "TEXT",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "TranscribeModelNote",
                table: "Recordings",
                type: "TEXT",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "TranscribeProgress",
                table: "Recordings",
                type: "INTEGER",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<long>(
                name: "TranscribeQueuedAt",
                table: "Recordings",
                type: "INTEGER",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "TranscribeRequestedBy",
                table: "Recordings",
                type: "TEXT",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "TranscribeState",
                table: "Recordings",
                type: "TEXT",
                nullable: false,
                defaultValue: "None");

            migrationBuilder.AddColumn<long>(
                name: "AudioMs",
                table: "LlmCalls",
                type: "INTEGER",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "CloudSpeechConsents",
                columns: table => new
                {
                    UserId = table.Column<Guid>(type: "TEXT", nullable: false),
                    ProviderId = table.Column<Guid>(type: "TEXT", nullable: false),
                    At = table.Column<long>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CloudSpeechConsents", x => new { x.UserId, x.ProviderId });
                    table.ForeignKey(
                        name: "FK_CloudSpeechConsents_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "SpeechModelOffers",
                columns: table => new
                {
                    Ref = table.Column<string>(type: "TEXT", maxLength: 300, nullable: false),
                    IsCloud = table.Column<bool>(type: "INTEGER", nullable: false),
                    ProviderId = table.Column<Guid>(type: "TEXT", nullable: true),
                    ModelId = table.Column<string>(type: "TEXT", maxLength: 200, nullable: false),
                    Label = table.Column<string>(type: "TEXT", maxLength: 200, nullable: false),
                    PriceLabel = table.Column<string>(type: "TEXT", maxLength: 200, nullable: true),
                    Offered = table.Column<bool>(type: "INTEGER", nullable: false),
                    IsDefault = table.Column<bool>(type: "INTEGER", nullable: false),
                    AddedAt = table.Column<long>(type: "INTEGER", nullable: false),
                    DeletedAt = table.Column<long>(type: "INTEGER", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SpeechModelOffers", x => x.Ref);
                    table.CheckConstraint("CK_SpeechModelOffers_Label_Length", "length(\"Label\") <= 200");
                    table.CheckConstraint("CK_SpeechModelOffers_ModelId_Length", "length(\"ModelId\") <= 200");
                    table.CheckConstraint("CK_SpeechModelOffers_Ref_Length", "length(\"Ref\") <= 300");
                });

            migrationBuilder.UpdateData(
                table: "ServerSettings",
                keyColumn: "Id",
                keyValue: 1,
                columns: new[] { "CloudSpeechChangedAt", "ServerTranscriptionChangedAt" },
                values: new object[] { null, null });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "CloudSpeechConsents");

            migrationBuilder.DropTable(
                name: "SpeechModelOffers");

            migrationBuilder.DropColumn(
                name: "CloudSpeechAllowed",
                table: "ServerSettings");

            migrationBuilder.DropColumn(
                name: "CloudSpeechChangedAt",
                table: "ServerSettings");

            migrationBuilder.DropColumn(
                name: "ServerTranscriptionChangedAt",
                table: "ServerSettings");

            migrationBuilder.DropColumn(
                name: "ServerTranscriptionEnabled",
                table: "ServerSettings");

            migrationBuilder.DropColumn(
                name: "TranscribeAttempts",
                table: "Recordings");

            migrationBuilder.DropColumn(
                name: "TranscribeClaimedBy",
                table: "Recordings");

            migrationBuilder.DropColumn(
                name: "TranscribeError",
                table: "Recordings");

            migrationBuilder.DropColumn(
                name: "TranscribeLeaseUntil",
                table: "Recordings");

            migrationBuilder.DropColumn(
                name: "TranscribeModel",
                table: "Recordings");

            migrationBuilder.DropColumn(
                name: "TranscribeModelNote",
                table: "Recordings");

            migrationBuilder.DropColumn(
                name: "TranscribeProgress",
                table: "Recordings");

            migrationBuilder.DropColumn(
                name: "TranscribeQueuedAt",
                table: "Recordings");

            migrationBuilder.DropColumn(
                name: "TranscribeRequestedBy",
                table: "Recordings");

            migrationBuilder.DropColumn(
                name: "TranscribeState",
                table: "Recordings");

            migrationBuilder.DropColumn(
                name: "AudioMs",
                table: "LlmCalls");
        }
    }
}
