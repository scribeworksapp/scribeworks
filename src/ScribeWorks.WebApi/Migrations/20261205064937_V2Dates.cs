using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ScribeWorks.WebApi.Migrations
{
    // V2's data conversion, split out so no raw SQL runs while EF's table rebuild of V2 is pending. Every statement only
    // touches values still stored as text, so a database that already ran the conversion inside V2 is left as it is.
    public partial class V2Dates : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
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
            // Nothing to undo: V2's Down already turns the columns back, and SQLite reads ticks back through the same casts.
        }
    }
}
