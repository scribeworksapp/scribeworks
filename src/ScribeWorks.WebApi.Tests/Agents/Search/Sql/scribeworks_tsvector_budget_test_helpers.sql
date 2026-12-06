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