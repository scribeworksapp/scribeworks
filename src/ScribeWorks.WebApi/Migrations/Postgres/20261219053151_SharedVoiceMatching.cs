using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ScribeWorks.WebApi.Migrations.Postgres
{
    /// <inheritdoc />
    public partial class SharedVoiceMatching : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "SharedConsentId",
                table: "VoiceProfiles",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Places",
                table: "VoiceEvents",
                type: "character varying(4000)",
                maxLength: 4000,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "SharedHash",
                table: "VoiceEvents",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "SharedVersion",
                table: "VoiceEvents",
                type: "character varying(40)",
                maxLength: 40,
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "VoiceUserId",
                table: "Speakers",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "SharedMatchingEnabled",
                table: "ServerSettings",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<string>(
                name: "SharedMatchingPlaces",
                table: "ServerSettings",
                type: "character varying(4000)",
                maxLength: 4000,
                nullable: true);

            migrationBuilder.CreateTable(
                name: "VoiceDeclines",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    RecordingId = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    At = table.Column<long>(type: "bigint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_VoiceDeclines", x => x.Id);
                    table.ForeignKey(
                        name: "FK_VoiceDeclines_Recordings_RecordingId",
                        column: x => x.RecordingId,
                        principalTable: "Recordings",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_VoiceDeclines_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.UpdateData(
                table: "ServerSettings",
                keyColumn: "Id",
                keyValue: 1,
                column: "SharedMatchingPlaces",
                value: null);

            migrationBuilder.AddCheckConstraint(
                name: "CK_VoiceEvents_Places_Length",
                table: "VoiceEvents",
                sql: "length(\"Places\") <= 4000");

            migrationBuilder.AddCheckConstraint(
                name: "CK_VoiceEvents_SharedHash_Length",
                table: "VoiceEvents",
                sql: "length(\"SharedHash\") <= 64");

            migrationBuilder.AddCheckConstraint(
                name: "CK_VoiceEvents_SharedVersion_Length",
                table: "VoiceEvents",
                sql: "length(\"SharedVersion\") <= 40");

            migrationBuilder.CreateIndex(
                name: "IX_Speakers_VoiceUserId",
                table: "Speakers",
                column: "VoiceUserId");

            migrationBuilder.AddCheckConstraint(
                name: "CK_ServerSettings_SharedMatchingPlaces_Length",
                table: "ServerSettings",
                sql: "length(\"SharedMatchingPlaces\") <= 4000");

            migrationBuilder.CreateIndex(
                name: "IX_VoiceDeclines_RecordingId_UserId",
                table: "VoiceDeclines",
                columns: new[] { "RecordingId", "UserId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_VoiceDeclines_UserId",
                table: "VoiceDeclines",
                column: "UserId");

            migrationBuilder.AddForeignKey(
                name: "FK_Speakers_Users_VoiceUserId",
                table: "Speakers",
                column: "VoiceUserId",
                principalTable: "Users",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Speakers_Users_VoiceUserId",
                table: "Speakers");

            migrationBuilder.DropTable(
                name: "VoiceDeclines");

            migrationBuilder.DropCheckConstraint(
                name: "CK_VoiceEvents_Places_Length",
                table: "VoiceEvents");

            migrationBuilder.DropCheckConstraint(
                name: "CK_VoiceEvents_SharedHash_Length",
                table: "VoiceEvents");

            migrationBuilder.DropCheckConstraint(
                name: "CK_VoiceEvents_SharedVersion_Length",
                table: "VoiceEvents");

            migrationBuilder.DropIndex(
                name: "IX_Speakers_VoiceUserId",
                table: "Speakers");

            migrationBuilder.DropCheckConstraint(
                name: "CK_ServerSettings_SharedMatchingPlaces_Length",
                table: "ServerSettings");

            migrationBuilder.DropColumn(
                name: "SharedConsentId",
                table: "VoiceProfiles");

            migrationBuilder.DropColumn(
                name: "Places",
                table: "VoiceEvents");

            migrationBuilder.DropColumn(
                name: "SharedHash",
                table: "VoiceEvents");

            migrationBuilder.DropColumn(
                name: "SharedVersion",
                table: "VoiceEvents");

            migrationBuilder.DropColumn(
                name: "VoiceUserId",
                table: "Speakers");

            migrationBuilder.DropColumn(
                name: "SharedMatchingEnabled",
                table: "ServerSettings");

            migrationBuilder.DropColumn(
                name: "SharedMatchingPlaces",
                table: "ServerSettings");
        }
    }
}
