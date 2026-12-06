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
            // Triggers must exist before the backfill so concurrent segment writes stay indexed; SHARE MODE keeps new rows
            // from appearing between backfill and trigger install without holding an exclusive lock for the whole copy.
            migrationBuilder.Sql("""
                CREATE OR REPLACE FUNCTION scribeworks_fold_diacritics(input text) RETURNS text
                LANGUAGE sql IMMUTABLE PARALLEL SAFE
                SET search_path FROM CURRENT
                AS $$
                SELECT replace(
                    replace(
                        replace(
                            regexp_replace(
                                regexp_replace(normalize(input, NFD), '[̀-ͯ]', '', 'g'),
                                '[øØ]', 'o', 'g'),
                            'ß', 'ss'),
                        'İ', 'i'),
                    'ı', 'i');
                $$;

                CREATE OR REPLACE FUNCTION scribeworks_ascii_downcase(input text) RETURNS text
                LANGUAGE sql IMMUTABLE PARALLEL SAFE
                SET search_path FROM CURRENT
                AS $$
                SELECT translate(input, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz');
                $$;

                CREATE OR REPLACE FUNCTION scribeworks_segment_search_vector(input text) RETURNS tsvector
                LANGUAGE sql IMMUTABLE PARALLEL SAFE
                SET search_path FROM CURRENT
                AS $$
                SELECT COALESCE(
                    array_to_tsvector(
                        ARRAY(
                            SELECT scribeworks_ascii_downcase(t)
                            FROM unnest(
                                regexp_split_to_array(
                                    trim(regexp_replace(scribeworks_fold_diacritics(input), '[^[:alnum:]ั-๏]+', ' ', 'g')),
                                    E'\\s+')) AS t
                            WHERE t <> '')),
                    ''::tsvector);
                $$;

                CREATE TABLE "RecordingSegmentsFts" (
                    "RecordingId" uuid NOT NULL,
                    "Index" integer NOT NULL,
                    "StartMs" bigint NOT NULL,
                    "Text" text NOT NULL,
                    "SearchVector" tsvector NOT NULL,
                    CONSTRAINT "PK_RecordingSegmentsFts" PRIMARY KEY ("RecordingId", "Index"));

                CREATE INDEX "IX_RecordingSegmentsFts_SearchVector" ON "RecordingSegmentsFts" USING gin ("SearchVector");

                CREATE OR REPLACE FUNCTION scribeworks_recording_segments_fts_insert() RETURNS trigger
                LANGUAGE plpgsql
                SET search_path FROM CURRENT
                AS $$
                BEGIN
                    INSERT INTO "RecordingSegmentsFts" ("RecordingId", "Index", "StartMs", "Text", "SearchVector")
                    VALUES (new."RecordingId", new."Index", new."StartMs", new."Text", scribeworks_segment_search_vector(new."Text"));
                    RETURN new;
                END;
                $$;

                CREATE OR REPLACE FUNCTION scribeworks_recording_segments_fts_delete() RETURNS trigger
                LANGUAGE plpgsql
                SET search_path FROM CURRENT
                AS $$
                BEGIN
                    DELETE FROM "RecordingSegmentsFts"
                    WHERE "RecordingId" = old."RecordingId" AND "Index" = old."Index";
                    RETURN old;
                END;
                $$;

                CREATE OR REPLACE FUNCTION scribeworks_recording_segments_fts_update() RETURNS trigger
                LANGUAGE plpgsql
                SET search_path FROM CURRENT
                AS $$
                BEGIN
                    DELETE FROM "RecordingSegmentsFts"
                    WHERE "RecordingId" = old."RecordingId" AND "Index" = old."Index";
                    INSERT INTO "RecordingSegmentsFts" ("RecordingId", "Index", "StartMs", "Text", "SearchVector")
                    VALUES (new."RecordingId", new."Index", new."StartMs", new."Text", scribeworks_segment_search_vector(new."Text"));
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
                    AFTER UPDATE OF "RecordingId", "Index", "StartMs", "Text" ON "RecordingSegments"
                    FOR EACH ROW EXECUTE FUNCTION scribeworks_recording_segments_fts_update();

                LOCK TABLE "RecordingSegments" IN SHARE MODE;

                INSERT INTO "RecordingSegmentsFts" ("RecordingId", "Index", "StartMs", "Text", "SearchVector")
                SELECT s."RecordingId", s."Index", s."StartMs", s."Text", scribeworks_segment_search_vector(s."Text")
                FROM "RecordingSegments" s;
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
                DROP FUNCTION IF EXISTS scribeworks_segment_search_vector(text);
                DROP FUNCTION IF EXISTS scribeworks_ascii_downcase(text);
                DROP FUNCTION IF EXISTS scribeworks_fold_diacritics(text);
                """);
        }
    }
}