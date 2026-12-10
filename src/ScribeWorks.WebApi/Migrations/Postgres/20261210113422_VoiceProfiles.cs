using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ScribeWorks.WebApi.Migrations.Postgres
{
    /// <inheritdoc />
    public partial class VoiceProfiles : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<long>(
                name: "LastSeenAt",
                table: "Users",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "VoiceMatch",
                table: "Speakers",
                type: "character varying(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "None");

            migrationBuilder.AddColumn<string>(
                name: "VoiceModelSha",
                table: "Speakers",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "VoiceScore",
                table: "Speakers",
                type: "double precision",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "VoicePolicyUrl",
                table: "ServerSettings",
                type: "character varying(500)",
                maxLength: 500,
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "VoiceProfilesEnabled",
                table: "ServerSettings",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<int>(
                name: "VoiceUnusedMonths",
                table: "ServerSettings",
                type: "integer",
                nullable: false,
                defaultValue: 12);

            migrationBuilder.CreateTable(
                name: "PhoneVoiceCopies",
                columns: table => new
                {
                    DeviceSessionId = table.Column<Guid>(type: "uuid", nullable: false),
                    HeldVersion = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: true),
                    SyncedAt = table.Column<long>(type: "bigint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PhoneVoiceCopies", x => x.DeviceSessionId);
                });

            migrationBuilder.CreateTable(
                name: "VoiceEnrolmentChunks",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    ConsentId = table.Column<Guid>(type: "uuid", nullable: false),
                    Step = table.Column<int>(type: "integer", nullable: false),
                    Print = table.Column<byte[]>(type: "bytea", nullable: false),
                    SpeechMs = table.Column<int>(type: "integer", nullable: false),
                    CreatedAt = table.Column<long>(type: "bigint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_VoiceEnrolmentChunks", x => x.Id);
                    table.CheckConstraint("CK_VoiceEnrolmentChunks_Step", "\"Step\" BETWEEN 1 AND 3");
                    table.ForeignKey(
                        name: "FK_VoiceEnrolmentChunks_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "VoiceEvents",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    Kind = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: false),
                    At = table.Column<long>(type: "bigint", nullable: false),
                    Client = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    SignedName = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: true),
                    Locale = table.Column<string>(type: "character varying(35)", maxLength: 35, nullable: true),
                    ConsentVersion = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: true),
                    ConsentHash = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true),
                    PolicyUrl = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_VoiceEvents", x => x.Id);
                    table.CheckConstraint("CK_VoiceEvents_Client_Length", "length(\"Client\") <= 80");
                    table.ForeignKey(
                        name: "FK_VoiceEvents_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "VoiceProfiles",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    ModelSha = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    Dim = table.Column<int>(type: "integer", nullable: false),
                    Print = table.Column<byte[]>(type: "bytea", nullable: false),
                    SpeechMs = table.Column<int>(type: "integer", nullable: false),
                    ConsentId = table.Column<Guid>(type: "uuid", nullable: false),
                    ConsentVersion = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: false),
                    CreatedAt = table.Column<long>(type: "bigint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_VoiceProfiles", x => x.Id);
                    table.CheckConstraint("CK_VoiceProfiles_ModelSha_Length", "length(\"ModelSha\") <= 64");
                    table.ForeignKey(
                        name: "FK_VoiceProfiles_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.UpdateData(
                table: "ServerSettings",
                keyColumn: "Id",
                keyValue: 1,
                columns: new[] { "VoicePolicyUrl", "VoiceUnusedMonths" },
                values: new object[] { null, 12 });

            migrationBuilder.AddCheckConstraint(
                name: "CK_ServerSettings_VoicePolicyUrl_Length",
                table: "ServerSettings",
                sql: "length(\"VoicePolicyUrl\") <= 500");

            migrationBuilder.AddCheckConstraint(
                name: "CK_ServerSettings_VoiceUnusedMonths",
                table: "ServerSettings",
                sql: "\"VoiceUnusedMonths\" BETWEEN 1 AND 24");

            migrationBuilder.CreateIndex(
                name: "IX_VoiceEnrolmentChunks_UserId_ConsentId_Step",
                table: "VoiceEnrolmentChunks",
                columns: new[] { "UserId", "ConsentId", "Step" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_VoiceEvents_UserId_At",
                table: "VoiceEvents",
                columns: new[] { "UserId", "At" });

            migrationBuilder.CreateIndex(
                name: "IX_VoiceProfiles_UserId",
                table: "VoiceProfiles",
                column: "UserId",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "PhoneVoiceCopies");

            migrationBuilder.DropTable(
                name: "VoiceEnrolmentChunks");

            migrationBuilder.DropTable(
                name: "VoiceEvents");

            migrationBuilder.DropTable(
                name: "VoiceProfiles");

            migrationBuilder.DropCheckConstraint(
                name: "CK_ServerSettings_VoicePolicyUrl_Length",
                table: "ServerSettings");

            migrationBuilder.DropCheckConstraint(
                name: "CK_ServerSettings_VoiceUnusedMonths",
                table: "ServerSettings");

            migrationBuilder.DropColumn(
                name: "LastSeenAt",
                table: "Users");

            migrationBuilder.DropColumn(
                name: "VoiceMatch",
                table: "Speakers");

            migrationBuilder.DropColumn(
                name: "VoiceModelSha",
                table: "Speakers");

            migrationBuilder.DropColumn(
                name: "VoiceScore",
                table: "Speakers");

            migrationBuilder.DropColumn(
                name: "VoicePolicyUrl",
                table: "ServerSettings");

            migrationBuilder.DropColumn(
                name: "VoiceProfilesEnabled",
                table: "ServerSettings");

            migrationBuilder.DropColumn(
                name: "VoiceUnusedMonths",
                table: "ServerSettings");
        }
    }
}
