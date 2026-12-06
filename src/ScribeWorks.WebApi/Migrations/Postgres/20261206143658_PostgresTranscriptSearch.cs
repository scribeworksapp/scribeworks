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
            // Collation pg_c_utf8 keeps Unicode letter/digit/mark classes and lower() stable even when the database uses LOCALE C.
            migrationBuilder.Sql("""
                CREATE OR REPLACE FUNCTION scribeworks_is_search_separator(c text) RETURNS boolean
                LANGUAGE sql IMMUTABLE PARALLEL SAFE
                SET search_path FROM CURRENT
                AS $$
                SELECT length(c) <> 1
                    OR c COLLATE "pg_c_utf8" ~ '^[[:space:]]$'
                    OR c COLLATE "pg_c_utf8" ~ '^[[:cntrl:]]$'
                    OR c COLLATE "pg_c_utf8" ~ '^[[:punct:]]$'
                    OR c IN (
                        chr(8203), chr(8204), chr(8205), chr(8206), chr(8207),
                        chr(8232), chr(8233), chr(65279));
                $$;

                CREATE OR REPLACE FUNCTION scribeworks_fold_search_text(input text) RETURNS text
                LANGUAGE sql IMMUTABLE PARALLEL SAFE
                SET search_path FROM CURRENT
                AS $$
                SELECT lower(
                    normalize(
                        regexp_replace(normalize(input, NFD), '[̀-ͯ]', '', 'g'),
                        NFC) COLLATE "pg_c_utf8");
                $$;

                CREATE OR REPLACE FUNCTION scribeworks_collect_search_terms(folded text, term_limit int) RETURNS text[]
                LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE
                SET search_path FROM CURRENT
                AS $$
                DECLARE
                    i int;
                    c text;
                    current text := '';
                    terms text[] := ARRAY[]::text[];
                    max_octets constant int := 2046;
                    max_positions constant int := 16383;
                BEGIN
                    IF folded IS NULL OR folded = '' THEN
                        RETURN terms;
                    END IF;

                    i := 1;
                    WHILE i <= length(folded) LOOP
                        c := substr(folded, i, 1);
                        IF NOT scribeworks_is_search_separator(c) THEN
                            current := current || c;
                        ELSIF current <> '' THEN
                            IF octet_length(current) <= max_octets THEN
                                terms := array_append(terms, current);
                            END IF;
                            current := '';
                            IF coalesce(array_length(terms, 1), 0) >= max_positions
                                OR (term_limit > 0 AND coalesce(array_length(terms, 1), 0) >= term_limit) THEN
                                EXIT;
                            END IF;
                        END IF;
                        i := i + 1;
                    END LOOP;

                    IF current <> ''
                        AND coalesce(array_length(terms, 1), 0) < max_positions
                        AND (term_limit = 0 OR coalesce(array_length(terms, 1), 0) < term_limit)
                        AND octet_length(current) <= max_octets THEN
                        terms := array_append(terms, current);
                    END IF;

                    RETURN terms;
                END;
                $$;

                CREATE OR REPLACE FUNCTION scribeworks_search_index_terms(input text) RETURNS text[]
                LANGUAGE sql IMMUTABLE PARALLEL SAFE
                SET search_path FROM CURRENT
                AS $$
                SELECT scribeworks_collect_search_terms(
                    scribeworks_fold_search_text(input),
                    0);
                $$;

                CREATE OR REPLACE FUNCTION scribeworks_search_query_terms(input text) RETURNS text[]
                LANGUAGE sql IMMUTABLE PARALLEL SAFE
                SET search_path FROM CURRENT
                AS $$
                SELECT scribeworks_collect_search_terms(
                    scribeworks_fold_search_text(input),
                    12);
                $$;

                CREATE OR REPLACE FUNCTION scribeworks_search_tsquery(input text) RETURNS tsquery
                LANGUAGE sql IMMUTABLE PARALLEL SAFE
                SET search_path FROM CURRENT
                AS $$
                SELECT (
                    SELECT string_agg(quote_literal(t), ' & ' ORDER BY u.ord)::tsquery
                    FROM unnest(scribeworks_search_query_terms(input)) WITH ORDINALITY AS u(t, ord)
                );
                $$;

                CREATE OR REPLACE FUNCTION scribeworks_segment_search_vector(input text) RETURNS tsvector
                LANGUAGE sql IMMUTABLE PARALLEL SAFE
                SET search_path FROM CURRENT
                AS $$
                SELECT COALESCE(
                    (
                        SELECT string_agg(quote_literal(t) || ':' || ord::int, ' ' ORDER BY ord)::tsvector
                        FROM unnest(scribeworks_search_index_terms(input)) WITH ORDINALITY AS u(t, ord)
                    ),
                    ''::tsvector);
                $$;

                CREATE OR REPLACE FUNCTION scribeworks_ascii_downcase(input text) RETURNS text
                LANGUAGE sql IMMUTABLE PARALLEL SAFE
                SET search_path FROM CURRENT
                AS $$
                SELECT translate(input, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz');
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
                DROP FUNCTION IF EXISTS scribeworks_search_tsquery(text);
                DROP FUNCTION IF EXISTS scribeworks_search_query_terms(text);
                DROP FUNCTION IF EXISTS scribeworks_search_index_terms(text);
                DROP FUNCTION IF EXISTS scribeworks_collect_search_terms(text, int);
                DROP FUNCTION IF EXISTS scribeworks_fold_search_text(text);
                DROP FUNCTION IF EXISTS scribeworks_is_search_separator(text);
                DROP FUNCTION IF EXISTS scribeworks_ascii_downcase(text);
                """);
        }
    }
}