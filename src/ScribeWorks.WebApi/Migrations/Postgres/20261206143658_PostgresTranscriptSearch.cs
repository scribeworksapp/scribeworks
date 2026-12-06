using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ScribeWorks.WebApi.Migrations.Postgres
{
    /// <inheritdoc />
    public partial class PostgresTranscriptSearch : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                CREATE OR REPLACE FUNCTION scribeworks_fold_diacritics(input text) RETURNS text
                LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
                SELECT translate(
                    translate(
                        translate(input,
                            'àáâäãåăąāæçćčĉċďđèéêëēėęěğĝĥħìíîïīįıĵķĺļľłñńņňòóôöõøōőœŕŗřśšşșßťţțùúûüūůűųŵýÿźžż',
                            'aaaaaaaaeccccddeeeeeeghhhiiiiiijkllllnnnnnooooooorrrsssssstttuuuuuuuwyyzzz'),
                        'ÀÁÂÄÃÅĂĄĀÆÇĆČĈĊĎĐÈÉÊËĒĖĘĚĞĜĤĦÌÍÎÏĪĮİĴĶĹĻĽŁÑŃŅŇÒÓÔÖÕØŌŐŒŔŖŘŚŠŞȘŤŢȚÙÚÛÜŪŮŰŲŴÝŸŹŽŻ',
                        'AAAAAAAACCCCDDEEEEEEGHHHIIIIIIJKLLLLNNNNNOOOOOORRRSSSSTTTUUUUUUWYYZZZ'),
                    'čďěňřšťůž',
                    'cdenrstuz');
                $$;

                CREATE TABLE "RecordingSegmentsFts" (
                    "RecordingId" uuid NOT NULL,
                    "StartMs" bigint NOT NULL,
                    "Text" text NOT NULL,
                    "SearchVector" tsvector NOT NULL);

                CREATE INDEX "IX_RecordingSegmentsFts_SearchVector" ON "RecordingSegmentsFts" USING gin ("SearchVector");

                INSERT INTO "RecordingSegmentsFts" ("RecordingId", "StartMs", "Text", "SearchVector")
                SELECT "RecordingId", "StartMs", "Text", to_tsvector('simple', scribeworks_fold_diacritics("Text"))
                FROM "RecordingSegments";

                CREATE OR REPLACE FUNCTION scribeworks_recording_segments_fts_insert() RETURNS trigger
                LANGUAGE plpgsql AS $$
                BEGIN
                    INSERT INTO "RecordingSegmentsFts" ("RecordingId", "StartMs", "Text", "SearchVector")
                    VALUES (new."RecordingId", new."StartMs", new."Text", to_tsvector('simple', scribeworks_fold_diacritics(new."Text")));
                    RETURN new;
                END;
                $$;

                CREATE OR REPLACE FUNCTION scribeworks_recording_segments_fts_delete() RETURNS trigger
                LANGUAGE plpgsql AS $$
                BEGIN
                    DELETE FROM "RecordingSegmentsFts" f
                    WHERE f.ctid IN (
                        SELECT f2.ctid FROM "RecordingSegmentsFts" f2
                        WHERE f2."RecordingId" = old."RecordingId" AND f2."StartMs" = old."StartMs" AND f2."Text" = old."Text"
                        LIMIT 1);
                    RETURN old;
                END;
                $$;

                CREATE OR REPLACE FUNCTION scribeworks_recording_segments_fts_update() RETURNS trigger
                LANGUAGE plpgsql AS $$
                BEGIN
                    DELETE FROM "RecordingSegmentsFts" f
                    WHERE f.ctid IN (
                        SELECT f2.ctid FROM "RecordingSegmentsFts" f2
                        WHERE f2."RecordingId" = old."RecordingId" AND f2."StartMs" = old."StartMs" AND f2."Text" = old."Text"
                        LIMIT 1);
                    INSERT INTO "RecordingSegmentsFts" ("RecordingId", "StartMs", "Text", "SearchVector")
                    VALUES (new."RecordingId", new."StartMs", new."Text", to_tsvector('simple', scribeworks_fold_diacritics(new."Text")));
                    RETURN new;
                END;
                $$;

                CREATE TRIGGER "RecordingSegments_Fts_Insert"
                    AFTER INSERT ON "RecordingSegments"
                    FOR EACH ROW EXECUTE FUNCTION scribeworks_recording_segments_fts_insert();

                CREATE TRIGGER "RecordingSegments_Fts_Delete"
                    AFTER DELETE ON "RecordingSegments"
                    FOR EACH ROW EXECUTE FUNCTION scribeworks_recording_segments_fts_delete();

                CREATE TRIGGER "RecordingSegments_Fts_Update"
                    AFTER UPDATE OF "RecordingId", "StartMs", "Text" ON "RecordingSegments"
                    FOR EACH ROW EXECUTE FUNCTION scribeworks_recording_segments_fts_update();
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                DROP TRIGGER IF EXISTS "RecordingSegments_Fts_Update" ON "RecordingSegments";
                DROP TRIGGER IF EXISTS "RecordingSegments_Fts_Delete" ON "RecordingSegments";
                DROP TRIGGER IF EXISTS "RecordingSegments_Fts_Insert" ON "RecordingSegments";
                DROP FUNCTION IF EXISTS scribeworks_recording_segments_fts_update();
                DROP FUNCTION IF EXISTS scribeworks_recording_segments_fts_delete();
                DROP FUNCTION IF EXISTS scribeworks_recording_segments_fts_insert();
                DROP TABLE IF EXISTS "RecordingSegmentsFts";
                DROP FUNCTION IF EXISTS scribeworks_fold_diacritics(text);
                """);
        }
    }
}