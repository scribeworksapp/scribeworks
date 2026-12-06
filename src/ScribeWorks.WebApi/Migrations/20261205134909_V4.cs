using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ScribeWorks.WebApi.Migrations
{
    /// <inheritdoc />
    public partial class V4 : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "HandSpeakerId",
                table: "RecordingSegments",
                type: "TEXT",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "MachineSpeakerId",
                table: "RecordingSegments",
                type: "TEXT",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "SpeakersEngine",
                table: "Recordings",
                type: "TEXT",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "SpeakersError",
                table: "Recordings",
                type: "TEXT",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "SpeakersExpected",
                table: "Recordings",
                type: "INTEGER",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "SpeakersFoundAt",
                table: "Recordings",
                type: "INTEGER",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "SpeakersKeepFixes",
                table: "Recordings",
                type: "INTEGER",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<int>(
                name: "SpeakersProgress",
                table: "Recordings",
                type: "INTEGER",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<string>(
                name: "SpeakersState",
                table: "Recordings",
                type: "TEXT",
                nullable: false,
                defaultValue: "None");

            migrationBuilder.CreateTable(
                name: "Speakers",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "TEXT", nullable: false),
                    RecordingId = table.Column<Guid>(type: "TEXT", nullable: false),
                    Number = table.Column<int>(type: "INTEGER", nullable: false),
                    Name = table.Column<string>(type: "TEXT", maxLength: 100, nullable: true),
                    MergedIntoId = table.Column<Guid>(type: "TEXT", nullable: true),
                    RemovedAt = table.Column<long>(type: "INTEGER", nullable: true),
                    CreatedAt = table.Column<long>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Speakers", x => x.Id);
                    table.CheckConstraint("CK_Speakers_Name_Length", "length(\"Name\") <= 100");
                    table.ForeignKey(
                        name: "FK_Speakers_Recordings_RecordingId",
                        column: x => x.RecordingId,
                        principalTable: "Recordings",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_Speakers_Speakers_MergedIntoId",
                        column: x => x.MergedIntoId,
                        principalTable: "Speakers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_RecordingSegments_HandSpeakerId",
                table: "RecordingSegments",
                column: "HandSpeakerId");

            migrationBuilder.CreateIndex(
                name: "IX_RecordingSegments_MachineSpeakerId",
                table: "RecordingSegments",
                column: "MachineSpeakerId");

            migrationBuilder.CreateIndex(
                name: "IX_Speakers_MergedIntoId",
                table: "Speakers",
                column: "MergedIntoId");

            migrationBuilder.CreateIndex(
                name: "IX_Speakers_RecordingId_Number",
                table: "Speakers",
                columns: new[] { "RecordingId", "Number" },
                unique: true);

            migrationBuilder.AddForeignKey(
                name: "FK_RecordingSegments_Speakers_HandSpeakerId",
                table: "RecordingSegments",
                column: "HandSpeakerId",
                principalTable: "Speakers",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_RecordingSegments_Speakers_MachineSpeakerId",
                table: "RecordingSegments",
                column: "MachineSpeakerId",
                principalTable: "Speakers",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_RecordingSegments_Speakers_HandSpeakerId",
                table: "RecordingSegments");

            migrationBuilder.DropForeignKey(
                name: "FK_RecordingSegments_Speakers_MachineSpeakerId",
                table: "RecordingSegments");

            migrationBuilder.DropTable(
                name: "Speakers");

            migrationBuilder.DropIndex(
                name: "IX_RecordingSegments_HandSpeakerId",
                table: "RecordingSegments");

            migrationBuilder.DropIndex(
                name: "IX_RecordingSegments_MachineSpeakerId",
                table: "RecordingSegments");

            migrationBuilder.DropColumn(
                name: "HandSpeakerId",
                table: "RecordingSegments");

            migrationBuilder.DropColumn(
                name: "MachineSpeakerId",
                table: "RecordingSegments");

            migrationBuilder.DropColumn(
                name: "SpeakersEngine",
                table: "Recordings");

            migrationBuilder.DropColumn(
                name: "SpeakersError",
                table: "Recordings");

            migrationBuilder.DropColumn(
                name: "SpeakersExpected",
                table: "Recordings");

            migrationBuilder.DropColumn(
                name: "SpeakersFoundAt",
                table: "Recordings");

            migrationBuilder.DropColumn(
                name: "SpeakersKeepFixes",
                table: "Recordings");

            migrationBuilder.DropColumn(
                name: "SpeakersProgress",
                table: "Recordings");

            migrationBuilder.DropColumn(
                name: "SpeakersState",
                table: "Recordings");
        }
    }
}
