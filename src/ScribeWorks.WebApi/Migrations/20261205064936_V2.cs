using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ScribeWorks.WebApi.Migrations
{
    /// <inheritdoc />
    public partial class V2 : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<long>(
                name: "CreatedAt",
                table: "Users",
                type: "INTEGER",
                nullable: false,
                oldClrType: typeof(DateTimeOffset),
                oldType: "TEXT");

            migrationBuilder.AlterColumn<long>(
                name: "UploadedAt",
                table: "Recordings",
                type: "INTEGER",
                nullable: false,
                oldClrType: typeof(DateTimeOffset),
                oldType: "TEXT");

            migrationBuilder.AlterColumn<long>(
                name: "RecordedAt",
                table: "Recordings",
                type: "INTEGER",
                nullable: false,
                oldClrType: typeof(DateTimeOffset),
                oldType: "TEXT");

            migrationBuilder.AlterColumn<long>(
                name: "DeletedAt",
                table: "Recordings",
                type: "INTEGER",
                nullable: true,
                oldClrType: typeof(DateTimeOffset),
                oldType: "TEXT",
                oldNullable: true);

            migrationBuilder.AddColumn<int>(
                name: "RecordedOffsetMinutes",
                table: "Recordings",
                type: "INTEGER",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AlterColumn<long>(
                name: "UsedAt",
                table: "DeviceSignInCodes",
                type: "INTEGER",
                nullable: true,
                oldClrType: typeof(DateTimeOffset),
                oldType: "TEXT",
                oldNullable: true);

            migrationBuilder.AlterColumn<long>(
                name: "CreatedAt",
                table: "DeviceSignInCodes",
                type: "INTEGER",
                nullable: false,
                oldClrType: typeof(DateTimeOffset),
                oldType: "TEXT");

            migrationBuilder.AlterColumn<long>(
                name: "LastUsedAt",
                table: "DeviceSessions",
                type: "INTEGER",
                nullable: false,
                oldClrType: typeof(DateTimeOffset),
                oldType: "TEXT");

            migrationBuilder.AlterColumn<long>(
                name: "ExpiresAt",
                table: "DeviceSessions",
                type: "INTEGER",
                nullable: false,
                oldClrType: typeof(DateTimeOffset),
                oldType: "TEXT");

            migrationBuilder.AlterColumn<long>(
                name: "EndedAt",
                table: "DeviceSessions",
                type: "INTEGER",
                nullable: true,
                oldClrType: typeof(DateTimeOffset),
                oldType: "TEXT",
                oldNullable: true);

            migrationBuilder.AlterColumn<long>(
                name: "CreatedAt",
                table: "DeviceSessions",
                type: "INTEGER",
                nullable: false,
                oldClrType: typeof(DateTimeOffset),
                oldType: "TEXT");

            // Existing rows hold .NET's text form ("2026-12-05 07:15:00.1234567+07:00"): keep each recording's offset, then
            // turn every text instant into UTC ticks (unix seconds * 10^7 + the 0001-01-01 epoch + the fraction).
            migrationBuilder.Sql(
                """
                UPDATE "Recordings" SET "RecordedOffsetMinutes" =
                    CASE substr("RecordedAt", -6, 1) WHEN '-' THEN -1 ELSE 1 END
                    * (CAST(substr("RecordedAt", -5, 2) AS INTEGER) * 60 + CAST(substr("RecordedAt", -2, 2) AS INTEGER))
                WHERE typeof("RecordedAt") = 'text';
                """);
            migrationBuilder.Sql(TextToTicks("Users", "CreatedAt"));
            migrationBuilder.Sql(TextToTicks("Recordings", "UploadedAt"));
            migrationBuilder.Sql(TextToTicks("Recordings", "RecordedAt"));
            migrationBuilder.Sql(TextToTicks("Recordings", "DeletedAt"));
            migrationBuilder.Sql(TextToTicks("DeviceSignInCodes", "UsedAt"));
            migrationBuilder.Sql(TextToTicks("DeviceSignInCodes", "CreatedAt"));
            migrationBuilder.Sql(TextToTicks("DeviceSessions", "LastUsedAt"));
            migrationBuilder.Sql(TextToTicks("DeviceSessions", "ExpiresAt"));
            migrationBuilder.Sql(TextToTicks("DeviceSessions", "EndedAt"));
            migrationBuilder.Sql(TextToTicks("DeviceSessions", "CreatedAt"));
        }

        // The column's text instant as UTC ticks. The fraction sits between the '.' and the trailing "+hh:mm".
        private static string TextToTicks(string table, string column) =>
            $"""
            UPDATE "{table}" SET "{column}" =
                unixepoch("{column}") * 10000000 + 621355968000000000
                + CASE WHEN instr("{column}", '.') > 0
                    THEN CAST(substr(substr("{column}", instr("{column}", '.') + 1, length("{column}") - 6 - instr("{column}", '.')) || '0000000', 1, 7) AS INTEGER)
                    ELSE 0 END
            WHERE typeof("{column}") = 'text';
            """;

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "RecordedOffsetMinutes",
                table: "Recordings");

            migrationBuilder.AlterColumn<DateTimeOffset>(
                name: "CreatedAt",
                table: "Users",
                type: "TEXT",
                nullable: false,
                oldClrType: typeof(long),
                oldType: "INTEGER");

            migrationBuilder.AlterColumn<DateTimeOffset>(
                name: "UploadedAt",
                table: "Recordings",
                type: "TEXT",
                nullable: false,
                oldClrType: typeof(long),
                oldType: "INTEGER");

            migrationBuilder.AlterColumn<DateTimeOffset>(
                name: "RecordedAt",
                table: "Recordings",
                type: "TEXT",
                nullable: false,
                oldClrType: typeof(long),
                oldType: "INTEGER");

            migrationBuilder.AlterColumn<DateTimeOffset>(
                name: "DeletedAt",
                table: "Recordings",
                type: "TEXT",
                nullable: true,
                oldClrType: typeof(long),
                oldType: "INTEGER",
                oldNullable: true);

            migrationBuilder.AlterColumn<DateTimeOffset>(
                name: "UsedAt",
                table: "DeviceSignInCodes",
                type: "TEXT",
                nullable: true,
                oldClrType: typeof(long),
                oldType: "INTEGER",
                oldNullable: true);

            migrationBuilder.AlterColumn<DateTimeOffset>(
                name: "CreatedAt",
                table: "DeviceSignInCodes",
                type: "TEXT",
                nullable: false,
                oldClrType: typeof(long),
                oldType: "INTEGER");

            migrationBuilder.AlterColumn<DateTimeOffset>(
                name: "LastUsedAt",
                table: "DeviceSessions",
                type: "TEXT",
                nullable: false,
                oldClrType: typeof(long),
                oldType: "INTEGER");

            migrationBuilder.AlterColumn<DateTimeOffset>(
                name: "ExpiresAt",
                table: "DeviceSessions",
                type: "TEXT",
                nullable: false,
                oldClrType: typeof(long),
                oldType: "INTEGER");

            migrationBuilder.AlterColumn<DateTimeOffset>(
                name: "EndedAt",
                table: "DeviceSessions",
                type: "TEXT",
                nullable: true,
                oldClrType: typeof(long),
                oldType: "INTEGER",
                oldNullable: true);

            migrationBuilder.AlterColumn<DateTimeOffset>(
                name: "CreatedAt",
                table: "DeviceSessions",
                type: "TEXT",
                nullable: false,
                oldClrType: typeof(long),
                oldType: "INTEGER");
        }
    }
}
