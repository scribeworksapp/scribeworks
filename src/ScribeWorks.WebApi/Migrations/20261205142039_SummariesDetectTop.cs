using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ScribeWorks.WebApi.Migrations
{
    /// <inheritdoc />
    public partial class SummariesDetectTop : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_SummaryTemplates_Name_Length",
                table: "SummaryTemplates");

            migrationBuilder.AddColumn<string>(
                name: "DuplicatedFromName",
                table: "SummaryTemplates",
                type: "TEXT",
                maxLength: 60,
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "DetectTopTemplateId",
                table: "Summaries",
                type: "TEXT",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "DetectTopTemplateName",
                table: "Summaries",
                type: "TEXT",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "RequestedByUserId",
                table: "Summaries",
                type: "TEXT",
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "CK_SummaryTemplates_Name_Length",
                table: "SummaryTemplates",
                sql: "length(\"Name\") <= 60");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_SummaryTemplates_Name_Length",
                table: "SummaryTemplates");

            migrationBuilder.DropColumn(
                name: "DuplicatedFromName",
                table: "SummaryTemplates");

            migrationBuilder.DropColumn(
                name: "DetectTopTemplateId",
                table: "Summaries");

            migrationBuilder.DropColumn(
                name: "DetectTopTemplateName",
                table: "Summaries");

            migrationBuilder.DropColumn(
                name: "RequestedByUserId",
                table: "Summaries");

            migrationBuilder.AddCheckConstraint(
                name: "CK_SummaryTemplates_Name_Length",
                table: "SummaryTemplates",
                sql: "length(\"Name\") <= 80");
        }
    }
}
