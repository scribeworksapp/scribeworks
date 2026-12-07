using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ScribeWorks.WebApi.Migrations.Postgres
{
    /// <inheritdoc />
    public partial class PostgresLockScreenStart : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "StartedFrom",
                table: "Recordings",
                type: "text",
                nullable: false,
                defaultValue: "App");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "StartedFrom",
                table: "Recordings");
        }
    }
}
