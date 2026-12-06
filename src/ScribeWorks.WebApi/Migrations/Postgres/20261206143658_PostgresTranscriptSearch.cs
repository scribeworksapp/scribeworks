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
                CREATE OR REPLACE FUNCTION scribeworks_fold_search_text(input text) RETURNS text
                LANGUAGE sql IMMUTABLE PARALLEL SAFE
                SET search_path FROM CURRENT
                AS $$
                SELECT lower(
                    normalize(
                        regexp_replace(normalize(input, NFD), '[̀-ͯ]', '', 'g'),
                        NFC) COLLATE "pg_c_utf8");
                $$;

                CREATE OR REPLACE FUNCTION scribeworks_search_separator_class() RETURNS text
                LANGUAGE sql IMMUTABLE PARALLEL SAFE
                SET search_path FROM CURRENT
                AS $$
                SELECT '[[:space:][:cntrl:][:punct:]' ||
                    chr(8203) || chr(8204) || chr(8205) || chr(8206) || chr(8207) ||
                    chr(8232) || chr(8233) || chr(65279) || ']+';
                $$;

                CREATE OR REPLACE FUNCTION scribeworks_search_token_rows(input text)
                RETURNS TABLE(term text, term_ord int)
                LANGUAGE sql IMMUTABLE PARALLEL SAFE
                SET search_path FROM CURRENT
                AS $$
                SELECT eligible.term,
                       row_number() OVER (ORDER BY eligible.ord)::int AS term_ord
                FROM (
                    SELECT split.term, split.ord
                    FROM scribeworks_fold_search_text(input) AS folded
                    CROSS JOIN LATERAL regexp_split_to_table(
                        folded COLLATE "pg_c_utf8",
                        scribeworks_search_separator_class() COLLATE "pg_c_utf8"
                    ) WITH ORDINALITY AS split(term, ord)
                    WHERE split.term <> ''
                        AND octet_length(split.term) <= 2046
                ) AS eligible;
                $$;

                CREATE OR REPLACE FUNCTION scribeworks_collect_search_terms(input text, term_limit int) RETURNS text[]
                LANGUAGE sql IMMUTABLE PARALLEL SAFE
                SET search_path FROM CURRENT
                AS $$
                SELECT coalesce(
                    array_agg(t.term ORDER BY t.term_ord),
                    ARRAY[]::text[])
                FROM scribeworks_search_token_rows(input) AS t
                WHERE term_limit <= 0 OR t.term_ord <= term_limit;
                $$;

                CREATE OR REPLACE FUNCTION scribeworks_search_index_terms(input text) RETURNS text[]
                LANGUAGE sql IMMUTABLE PARALLEL SAFE
                SET search_path FROM CURRENT
                AS $$
                SELECT scribeworks_collect_search_terms(input, 0);
                $$;

                CREATE OR REPLACE FUNCTION scribeworks_search_query_terms(input text) RETURNS text[]
                LANGUAGE sql IMMUTABLE PARALLEL SAFE
                SET search_path FROM CURRENT
                AS $$
                SELECT scribeworks_collect_search_terms(input, 12);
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

                CREATE OR REPLACE FUNCTION scribeworks_tsvector_datum_bound_max() RETURNS int
                LANGUAGE sql IMMUTABLE PARALLEL SAFE
                SET search_path FROM CURRENT
                AS $$
                SELECT 1040000;
                $$;

                CREATE OR REPLACE FUNCTION scribeworks_lexeme_datum_bytes(term text, position_count int) RETURNS int
                LANGUAGE sql IMMUTABLE PARALLEL SAFE
                SET search_path FROM CURRENT
                AS $$
                SELECT 4
                    + octet_length(term)
                    + ((2 - octet_length(term) % 2) % 2)
                    + 2
                    + (2 * position_count);
                $$;

                CREATE OR REPLACE FUNCTION scribeworks_segment_search_vector_fast(input text) RETURNS tsvector
                LANGUAGE sql IMMUTABLE PARALLEL SAFE
                SET search_path FROM CURRENT
                AS $$
                WITH tokens AS (
                    SELECT t.term,
                           LEAST(t.term_ord, 16383)::int AS pos,
                           t.term_ord
                    FROM scribeworks_search_token_rows(input) AS t
                ),
                lexeme_agg AS (
                    SELECT tok.term,
                           min(tok.term_ord) AS first_ord,
                           (array_agg(DISTINCT tok.pos ORDER BY tok.pos))[1:256] AS positions
                    FROM tokens AS tok
                    GROUP BY tok.term
                ),
                lexeme_entries AS (
                    SELECT agg.first_ord,
                           quote_literal(agg.term) || ':' || array_to_string(agg.positions, ',') AS lex_text
                    FROM lexeme_agg AS agg
                    WHERE cardinality(agg.positions) > 0
                )
                SELECT coalesce(
                    (
                        SELECT string_agg(entry.lex_text, ' ' ORDER BY entry.first_ord)::tsvector
                        FROM lexeme_entries AS entry
                    ),
                    ''::tsvector);
                $$;

                CREATE OR REPLACE FUNCTION scribeworks_segment_search_vector_budgeted(input text) RETURNS tsvector
                LANGUAGE sql IMMUTABLE PARALLEL SAFE
                SET search_path FROM CURRENT
                AS $$
                WITH tokens AS (
                    SELECT t.term,
                           LEAST(t.term_ord, 16383)::int AS pos,
                           t.term_ord
                    FROM scribeworks_search_token_rows(input) AS t
                ),
                lexeme_agg AS (
                    SELECT tok.term,
                           min(tok.term_ord) AS first_ord,
                           (array_agg(DISTINCT tok.pos ORDER BY tok.pos))[1:256] AS positions
                    FROM tokens AS tok
                    GROUP BY tok.term
                ),
                lexeme_entries AS (
                    SELECT agg.first_ord,
                           quote_literal(agg.term) || ':' || array_to_string(agg.positions, ',') AS lex_text,
                           4
                               + octet_length(agg.term)
                               + ((2 - octet_length(agg.term) % 2) % 2)
                               + 2
                               + (2 * cardinality(agg.positions)) AS lex_datum_bytes
                    FROM lexeme_agg AS agg
                    WHERE cardinality(agg.positions) > 0
                ),
                lexeme_budget AS (
                    SELECT entry.first_ord,
                           entry.lex_text,
                           8 + sum(entry.lex_datum_bytes) OVER (ORDER BY entry.first_ord) AS datum_bound
                    FROM lexeme_entries AS entry
                ),
                admitted AS (
                    SELECT budget.first_ord, budget.lex_text
                    FROM lexeme_budget AS budget
                    WHERE budget.datum_bound <= scribeworks_tsvector_datum_bound_max()
                )
                SELECT coalesce(
                    (
                        SELECT string_agg(ad.lex_text, ' ' ORDER BY ad.first_ord)::tsvector
                        FROM admitted AS ad
                    ),
                    ''::tsvector);
                $$;

                CREATE OR REPLACE FUNCTION scribeworks_segment_search_vector(input text) RETURNS tsvector
                LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE
                SET search_path FROM CURRENT
                AS $$
                BEGIN
                    IF octet_length(input) <= 307200 THEN
                        RETURN scribeworks_segment_search_vector_fast(input);
                    END IF;

                    RETURN scribeworks_segment_search_vector_budgeted(input);
                END;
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
                DROP FUNCTION IF EXISTS scribeworks_segment_search_vector_budgeted(text);
                DROP FUNCTION IF EXISTS scribeworks_segment_search_vector_fast(text);
                DROP FUNCTION IF EXISTS scribeworks_lexeme_datum_bytes(text, int);
                DROP FUNCTION IF EXISTS scribeworks_tsvector_datum_bound_max();
                DROP FUNCTION IF EXISTS scribeworks_search_tsquery(text);
                DROP FUNCTION IF EXISTS scribeworks_search_query_terms(text);
                DROP FUNCTION IF EXISTS scribeworks_search_index_terms(text);
                DROP FUNCTION IF EXISTS scribeworks_collect_search_terms(text, int);
                DROP FUNCTION IF EXISTS scribeworks_search_token_rows(text);
                DROP FUNCTION IF EXISTS scribeworks_search_separator_class();
                DROP FUNCTION IF EXISTS scribeworks_fold_search_text(text);
                DROP FUNCTION IF EXISTS scribeworks_ascii_downcase(text);
                """);
        }
    }
}