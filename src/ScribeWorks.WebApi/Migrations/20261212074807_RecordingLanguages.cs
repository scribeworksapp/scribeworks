using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ScribeWorks.WebApi.Migrations
{
    /// <inheritdoc />
    public partial class RecordingLanguages : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "Language",
                table: "RecordingSegments",
                type: "TEXT",
                maxLength: 8,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Languages",
                table: "Recordings",
                type: "TEXT",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // DropColumn rebuilds the table on SQLite, which loses the triggers that keep RecordingSegmentsFts in step.
            migrationBuilder.Sql("""ALTER TABLE "RecordingSegments" DROP COLUMN "Language";""");
            migrationBuilder.Sql("""ALTER TABLE "Recordings" DROP COLUMN "Languages";""");
        }
    }
}
