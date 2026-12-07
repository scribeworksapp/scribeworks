using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ScribeWorks.WebApi.Migrations.Postgres
{
    /// <inheritdoc />
    public partial class PostgresPhoneSpeakers : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "SpeakersPhoneName",
                table: "Recordings",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "SpeakersSource",
                table: "Recordings",
                type: "text",
                nullable: false,
                defaultValue: "None");

            migrationBuilder.CreateTable(
                name: "RecordingSpeakerTurns",
                columns: table => new
                {
                    RecordingId = table.Column<Guid>(type: "uuid", nullable: false),
                    Index = table.Column<int>(type: "integer", nullable: false),
                    StartMs = table.Column<long>(type: "bigint", nullable: false),
                    EndMs = table.Column<long>(type: "bigint", nullable: false),
                    Number = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_RecordingSpeakerTurns", x => new { x.RecordingId, x.Index });
                    table.ForeignKey(
                        name: "FK_RecordingSpeakerTurns_Recordings_RecordingId",
                        column: x => x.RecordingId,
                        principalTable: "Recordings",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "RecordingSpeakerTurns");

            migrationBuilder.DropColumn(
                name: "SpeakersPhoneName",
                table: "Recordings");

            migrationBuilder.DropColumn(
                name: "SpeakersSource",
                table: "Recordings");
        }
    }
}
