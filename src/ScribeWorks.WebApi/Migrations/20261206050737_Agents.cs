using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ScribeWorks.WebApi.Migrations
{
    /// <inheritdoc />
    public partial class Agents : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "OAuthClients",
                columns: table => new
                {
                    ClientId = table.Column<string>(type: "TEXT", nullable: false),
                    ClientName = table.Column<string>(type: "TEXT", nullable: false),
                    ClientUri = table.Column<string>(type: "TEXT", nullable: true),
                    RedirectUrisJson = table.Column<string>(type: "TEXT", nullable: false),
                    CreatedAt = table.Column<long>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_OAuthClients", x => x.ClientId);
                });

            migrationBuilder.CreateTable(
                name: "ServerSettings",
                columns: table => new
                {
                    Id = table.Column<int>(type: "INTEGER", nullable: false),
                    AgentsEnabled = table.Column<bool>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ServerSettings", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "AgentConnections",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "TEXT", nullable: false),
                    UserId = table.Column<Guid>(type: "TEXT", nullable: false),
                    ClientId = table.Column<string>(type: "TEXT", nullable: false),
                    ClientName = table.Column<string>(type: "TEXT", nullable: false),
                    ClientSite = table.Column<string>(type: "TEXT", nullable: false),
                    Scope = table.Column<string>(type: "TEXT", nullable: false),
                    ConnectedAt = table.Column<long>(type: "INTEGER", nullable: false),
                    LastUsedAt = table.Column<long>(type: "INTEGER", nullable: true),
                    RefreshExpiresAt = table.Column<long>(type: "INTEGER", nullable: false),
                    RevokedAt = table.Column<long>(type: "INTEGER", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AgentConnections", x => x.Id);
                    table.ForeignKey(
                        name: "FK_AgentConnections_OAuthClients_ClientId",
                        column: x => x.ClientId,
                        principalTable: "OAuthClients",
                        principalColumn: "ClientId",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_AgentConnections_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "OAuthRequests",
                columns: table => new
                {
                    Id = table.Column<string>(type: "TEXT", nullable: false),
                    ClientId = table.Column<string>(type: "TEXT", nullable: false),
                    RedirectUri = table.Column<string>(type: "TEXT", nullable: false),
                    State = table.Column<string>(type: "TEXT", nullable: true),
                    CodeChallenge = table.Column<string>(type: "TEXT", nullable: false),
                    Scope = table.Column<string>(type: "TEXT", nullable: false),
                    Resource = table.Column<string>(type: "TEXT", nullable: false),
                    ExpiresAt = table.Column<long>(type: "INTEGER", nullable: false),
                    ConsumedAt = table.Column<long>(type: "INTEGER", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_OAuthRequests", x => x.Id);
                    table.ForeignKey(
                        name: "FK_OAuthRequests_OAuthClients_ClientId",
                        column: x => x.ClientId,
                        principalTable: "OAuthClients",
                        principalColumn: "ClientId",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "AgentActivity",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "TEXT", nullable: false),
                    UserId = table.Column<Guid>(type: "TEXT", nullable: false),
                    ConnectionId = table.Column<Guid>(type: "TEXT", nullable: false),
                    ClientName = table.Column<string>(type: "TEXT", nullable: false),
                    Tool = table.Column<string>(type: "TEXT", nullable: false),
                    RecordingId = table.Column<Guid>(type: "TEXT", nullable: true),
                    Target = table.Column<string>(type: "TEXT", maxLength: 300, nullable: false),
                    Result = table.Column<string>(type: "TEXT", nullable: false),
                    At = table.Column<long>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AgentActivity", x => x.Id);
                    table.CheckConstraint("CK_AgentActivity_Target_Length", "length(\"Target\") <= 300");
                    table.ForeignKey(
                        name: "FK_AgentActivity_AgentConnections_ConnectionId",
                        column: x => x.ConnectionId,
                        principalTable: "AgentConnections",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_AgentActivity_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "AgentTokens",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "TEXT", nullable: false),
                    ConnectionId = table.Column<Guid>(type: "TEXT", nullable: false),
                    Kind = table.Column<string>(type: "TEXT", nullable: false),
                    Hash = table.Column<string>(type: "TEXT", nullable: false),
                    ExpiresAt = table.Column<long>(type: "INTEGER", nullable: false),
                    UsedAt = table.Column<long>(type: "INTEGER", nullable: true),
                    RevokedAt = table.Column<long>(type: "INTEGER", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AgentTokens", x => x.Id);
                    table.ForeignKey(
                        name: "FK_AgentTokens_AgentConnections_ConnectionId",
                        column: x => x.ConnectionId,
                        principalTable: "AgentConnections",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "OAuthCodes",
                columns: table => new
                {
                    CodeHash = table.Column<string>(type: "TEXT", nullable: false),
                    ClientId = table.Column<string>(type: "TEXT", nullable: false),
                    UserId = table.Column<Guid>(type: "TEXT", nullable: false),
                    ConnectionId = table.Column<Guid>(type: "TEXT", nullable: false),
                    RedirectUri = table.Column<string>(type: "TEXT", nullable: false),
                    CodeChallenge = table.Column<string>(type: "TEXT", nullable: false),
                    Scope = table.Column<string>(type: "TEXT", nullable: false),
                    Resource = table.Column<string>(type: "TEXT", nullable: false),
                    ExpiresAt = table.Column<long>(type: "INTEGER", nullable: false),
                    RedeemedAt = table.Column<long>(type: "INTEGER", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_OAuthCodes", x => x.CodeHash);
                    table.ForeignKey(
                        name: "FK_OAuthCodes_AgentConnections_ConnectionId",
                        column: x => x.ConnectionId,
                        principalTable: "AgentConnections",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_OAuthCodes_OAuthClients_ClientId",
                        column: x => x.ClientId,
                        principalTable: "OAuthClients",
                        principalColumn: "ClientId",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_OAuthCodes_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.InsertData(
                table: "ServerSettings",
                columns: new[] { "Id", "AgentsEnabled" },
                values: new object[] { 1, true });

            migrationBuilder.CreateIndex(
                name: "IX_AgentActivity_ConnectionId",
                table: "AgentActivity",
                column: "ConnectionId");

            migrationBuilder.CreateIndex(
                name: "IX_AgentActivity_UserId_At",
                table: "AgentActivity",
                columns: new[] { "UserId", "At" });

            migrationBuilder.CreateIndex(
                name: "IX_AgentConnections_ClientId",
                table: "AgentConnections",
                column: "ClientId");

            migrationBuilder.CreateIndex(
                name: "IX_AgentConnections_UserId_RevokedAt",
                table: "AgentConnections",
                columns: new[] { "UserId", "RevokedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_AgentTokens_ConnectionId",
                table: "AgentTokens",
                column: "ConnectionId");

            migrationBuilder.CreateIndex(
                name: "IX_AgentTokens_Hash",
                table: "AgentTokens",
                column: "Hash",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_OAuthCodes_ClientId",
                table: "OAuthCodes",
                column: "ClientId");

            migrationBuilder.CreateIndex(
                name: "IX_OAuthCodes_ConnectionId",
                table: "OAuthCodes",
                column: "ConnectionId");

            migrationBuilder.CreateIndex(
                name: "IX_OAuthCodes_ExpiresAt",
                table: "OAuthCodes",
                column: "ExpiresAt");

            migrationBuilder.CreateIndex(
                name: "IX_OAuthCodes_UserId",
                table: "OAuthCodes",
                column: "UserId");

            migrationBuilder.CreateIndex(
                name: "IX_OAuthRequests_ClientId",
                table: "OAuthRequests",
                column: "ClientId");

            migrationBuilder.CreateIndex(
                name: "IX_OAuthRequests_ExpiresAt",
                table: "OAuthRequests",
                column: "ExpiresAt");

            // Transcript search (D15). RecordingSegments has no stable integer key, so this is a plain FTS5 table holding a copy
            // of each segment's text, kept in step by triggers, not an external-content one. A delete or update finds its row
            // by the old values (one row, if two segments are identical) and never fires for a speaker change.
            migrationBuilder.Sql("""
                CREATE VIRTUAL TABLE "RecordingSegmentsFts" USING fts5(
                    "RecordingId" UNINDEXED, "StartMs" UNINDEXED, "Text", tokenize = 'unicode61 remove_diacritics 2');
                """);
            migrationBuilder.Sql("""
                INSERT INTO "RecordingSegmentsFts" ("RecordingId", "StartMs", "Text")
                SELECT "RecordingId", "StartMs", "Text" FROM "RecordingSegments";
                """);
            migrationBuilder.Sql("""
                CREATE TRIGGER "RecordingSegments_Fts_Insert" AFTER INSERT ON "RecordingSegments" BEGIN
                    INSERT INTO "RecordingSegmentsFts" ("RecordingId", "StartMs", "Text") VALUES (new."RecordingId", new."StartMs", new."Text");
                END;
                """);
            migrationBuilder.Sql("""
                CREATE TRIGGER "RecordingSegments_Fts_Delete" AFTER DELETE ON "RecordingSegments" BEGIN
                    DELETE FROM "RecordingSegmentsFts" WHERE rowid IN (
                        SELECT rowid FROM "RecordingSegmentsFts"
                        WHERE "RecordingId" = old."RecordingId" AND "StartMs" = old."StartMs" AND "Text" = old."Text" LIMIT 1);
                END;
                """);
            migrationBuilder.Sql("""
                CREATE TRIGGER "RecordingSegments_Fts_Update" AFTER UPDATE OF "RecordingId", "StartMs", "Text" ON "RecordingSegments" BEGIN
                    DELETE FROM "RecordingSegmentsFts" WHERE rowid IN (
                        SELECT rowid FROM "RecordingSegmentsFts"
                        WHERE "RecordingId" = old."RecordingId" AND "StartMs" = old."StartMs" AND "Text" = old."Text" LIMIT 1);
                    INSERT INTO "RecordingSegmentsFts" ("RecordingId", "StartMs", "Text") VALUES (new."RecordingId", new."StartMs", new."Text");
                END;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""DROP TRIGGER "RecordingSegments_Fts_Update";""");
            migrationBuilder.Sql("""DROP TRIGGER "RecordingSegments_Fts_Delete";""");
            migrationBuilder.Sql("""DROP TRIGGER "RecordingSegments_Fts_Insert";""");
            migrationBuilder.Sql("""DROP TABLE "RecordingSegmentsFts";""");

            migrationBuilder.DropTable(
                name: "AgentActivity");

            migrationBuilder.DropTable(
                name: "AgentTokens");

            migrationBuilder.DropTable(
                name: "OAuthCodes");

            migrationBuilder.DropTable(
                name: "OAuthRequests");

            migrationBuilder.DropTable(
                name: "ServerSettings");

            migrationBuilder.DropTable(
                name: "AgentConnections");

            migrationBuilder.DropTable(
                name: "OAuthClients");
        }
    }
}
