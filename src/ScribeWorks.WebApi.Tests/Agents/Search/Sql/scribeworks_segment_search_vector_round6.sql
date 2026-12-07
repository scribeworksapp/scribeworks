CREATE OR REPLACE FUNCTION scribeworks_segment_search_vector_round6(input text) RETURNS tsvector
LANGUAGE sql IMMUTABLE PARALLEL SAFE
SET search_path FROM CURRENT
AS $$
WITH tokens AS (
    SELECT t.term,
           LEAST(t.term_ord, 16383)::int AS pos,
           t.term_ord
    FROM scribeworks_search_token_rows(input) AS t
),
distinct_positions AS (
    SELECT tok.term, tok.pos
    FROM tokens AS tok
    GROUP BY tok.term, tok.pos
),
lexeme_first AS (
    SELECT tok.term, min(tok.term_ord) AS first_ord
    FROM tokens AS tok
    GROUP BY tok.term
),
positions_ranked AS (
    SELECT dp.term,
           lf.first_ord,
           dp.pos,
           row_number() OVER (PARTITION BY dp.term ORDER BY dp.pos) AS pos_rank
    FROM distinct_positions AS dp
    INNER JOIN lexeme_first AS lf ON lf.term = dp.term
),
lexeme_positions AS (
    SELECT ranked.term,
           ranked.first_ord,
           coalesce(array_agg(ranked.pos ORDER BY ranked.pos), ARRAY[]::int[]) AS positions
    FROM positions_ranked AS ranked
    WHERE ranked.pos_rank <= 256
    GROUP BY ranked.term, ranked.first_ord
),
lexeme_entries AS (
    SELECT lp.term,
           lp.first_ord,
           lp.positions,
           quote_literal(lp.term) || ':' || array_to_string(lp.positions, ',') AS lex_text,
           scribeworks_lexeme_datum_bytes(lp.term, cardinality(lp.positions)) AS lex_datum_bytes
    FROM lexeme_positions AS lp
    WHERE cardinality(lp.positions) > 0
),
lexeme_budget AS (
    SELECT entry.term,
           entry.first_ord,
           entry.lex_text,
           8 + sum(entry.lex_datum_bytes) OVER (ORDER BY entry.first_ord) AS datum_bound
    FROM lexeme_entries AS entry
),
admitted AS (
    SELECT budget.term, budget.first_ord, budget.lex_text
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
