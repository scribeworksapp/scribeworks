using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ScribeWorks.WebApi.Migrations
{
    /// <inheritdoc />
    public partial class V3 : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<long>(
                name: "CopiedAt",
                table: "Recordings",
                type: "INTEGER",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "TranscribedAt",
                table: "Recordings",
                type: "INTEGER",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "CopiedAt",
                table: "Recordings");

            migrationBuilder.DropColumn(
                name: "TranscribedAt",
                table: "Recordings");
        }
    }
}
