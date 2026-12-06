#!/usr/bin/env bash
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BENCH_DB="sw_tsvector_bench_$$"
BENCH_RID='11111111-1111-1111-1111-111111111111'
BENCH_UID='22222222-2222-2222-2222-222222222222'

cleanup() {
  docker exec scribeworks-test-pg psql -U postgres -c "DROP DATABASE IF EXISTS \"$BENCH_DB\" WITH (FORCE)" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker exec scribeworks-test-pg psql -U postgres -c "CREATE DATABASE \"$BENCH_DB\"" >/dev/null
export SCRIBEWORKS_TEST_POSTGRES="Host=127.0.0.1;Port=55442;Username=postgres;Password=postgres;Database=$BENCH_DB"
(cd "$ROOT/src/ScribeWorks.WebApi" && dotnet ef database update --context AppDbContext >/dev/null)

git show 38b6eb2:src/ScribeWorks.WebApi/Migrations/Postgres/20261206143658_PostgresTranscriptSearch.cs \
  | sed -n '/CREATE OR REPLACE FUNCTION scribeworks_segment_search_vector(input text)/,/^\s*\$\$;/p' \
  | sed 's/^                //' \
  > /tmp/scribeworks_segment_search_vector_v38.sql

# current optimized lives in migration; extract after next line reads from file
sed -n '/CREATE OR REPLACE FUNCTION scribeworks_segment_search_vector(input text)/,/^\s*\$\$;/p' \
  "$ROOT/src/ScribeWorks.WebApi/Migrations/Postgres/20261206143658_PostgresTranscriptSearch.cs" \
  | sed 's/^                //' > /tmp/scribeworks_segment_search_vector_new.sql

docker exec scribeworks-test-pg psql -U postgres -d "$BENCH_DB" -q <<-EOSQL
INSERT INTO "Users" ("Id","Email","Name","State","IsAdmin","CreatedAt")
VALUES ('$BENCH_UID', 'bench@example.test', 'Bench', 'Approved', false, 0);
INSERT INTO "Recordings" ("Id","UserId","SourceKind","SourceName","ExternalId","Title","RecordedAt","RecordedOffsetMinutes","DurationMs","Words","UploadedAt","SendToWebhooks","SpeakersProgress","SpeakersKeepFixes")
VALUES ('$BENCH_RID', '$BENCH_UID', 'File', 'test', 'ext', 't', 0, 0, 0, 0, 0, false, 0, false);
EOSQL

install_fn() {
  docker exec -i scribeworks-test-pg psql -U postgres -d "$BENCH_DB" -q < "$1"
}

time_insert_words() {
  local wc=$1 idx=$2
  docker exec scribeworks-test-pg psql -U postgres -d "$BENCH_DB" -q -c \
    "DELETE FROM \"RecordingSegmentsFts\"; DELETE FROM \"RecordingSegments\";"
  /usr/bin/time -f "%e" docker exec scribeworks-test-pg psql -U postgres -d "$BENCH_DB" -q -c \
    "INSERT INTO \"RecordingSegments\" (\"RecordingId\", \"Index\", \"StartMs\", \"EndMs\", \"Text\")
     VALUES ('$BENCH_RID', $idx, 0, 1000,
       (SELECT string_agg('w' || g, ' ') FROM generate_series(1, $wc) g));" 2>&1 | tail -1
}

time_batch_21() {
  docker exec scribeworks-test-pg psql -U postgres -d "$BENCH_DB" -q -c \
    "DELETE FROM \"RecordingSegmentsFts\"; DELETE FROM \"RecordingSegments\";"
  /usr/bin/time -f "%e" docker exec scribeworks-test-pg psql -U postgres -d "$BENCH_DB" -q -c \
    "INSERT INTO \"RecordingSegments\" (\"RecordingId\", \"Index\", \"StartMs\", \"EndMs\", \"Text\")
     SELECT '$BENCH_RID', g, g*1000, g*1000+999, 'short seg ' || g || ' alpha beta'
     FROM generate_series(1, 21) g;" 2>&1 | tail -1
}

time_backfill_5k() {
  docker exec scribeworks-test-pg psql -U postgres -d "$BENCH_DB" -q -c \
    "DELETE FROM \"RecordingSegmentsFts\";"
  /usr/bin/time -f "%e" docker exec scribeworks-test-pg psql -U postgres -d "$BENCH_DB" -q -c \
    "INSERT INTO \"RecordingSegmentsFts\" (\"RecordingId\", \"Index\", \"StartMs\", \"Text\", \"SearchVector\")
     SELECT '$BENCH_RID', g, g*1000, 'seg' || g, scribeworks_segment_search_vector('seg' || g || ' ord' || g)
     FROM generate_series(1, 5000) g;" 2>&1 | tail -1
}

run_pair_fn() {
  local label=$1
  local runner=$2
  install_fn /tmp/scribeworks_segment_search_vector_v38.sql
  local old
  old=$($runner)
  install_fn /tmp/scribeworks_segment_search_vector_new.sql
  local new
  new=$($runner)
  printf "| %s | %s | %s |\n" "$label" "$old" "$new"
}

run_pair_insert() {
  local label=$1 wc=$2 idx=$3
  install_fn /tmp/scribeworks_segment_search_vector_v38.sql
  local old
  old=$(time_insert_words "$wc" "$idx")
  install_fn /tmp/scribeworks_segment_search_vector_new.sql
  local new
  new=$(time_insert_words "$wc" "$idx")
  printf "| %s | %s | %s |\n" "$label" "$old" "$new"
}

echo "| workload | 38b6eb2 (s) | optimized (s) |"
echo "|---|---:|---:|"
run_pair_fn "21-word batch" time_batch_21
run_pair_insert "1k words" 1000 1000
run_pair_insert "8k words" 8192 8192
run_pair_insert "16k words" 16384 16384
run_pair_insert "32k words" 32768 32768
run_pair_insert "32k distinct" 32768 32769
run_pair_fn "5k backfill" time_backfill_5k