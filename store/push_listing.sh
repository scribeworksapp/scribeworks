#!/usr/bin/env bash
# The only place fastlane is called.
#
#   store/push_listing.sh <ios|android> <push|verify|submit>
#
#   push    stage and check the listing, then upload it (deliver / supply). Never submits for review and never
#           releases (automatic_release false).
#   verify  dry run. Android: a Play edit with validate_only, which checks text and images and discards the edit.
#           iOS: deliver has no validate-only mode, so this only downloads the current listing; it proves the key,
#           the app record and the runner, not the text or screenshots.
#   submit  never touches the listing. Android: promotes the internal track's rolled-out release to PLAY_TRACK
#           (alpha|production) with PLAY_RELEASE_STATUS (completed|draft). iOS: attaches the newest processed
#           TestFlight build to the version on Prepare for Submission and submits it for review.
#
# Secrets come from the environment: ASC_API_KEY_ID, ASC_API_KEY_ISSUER_ID, ASC_API_KEY_P8 (iOS) and
# GOOGLE_PLAY_SERVICE_ACCOUNT_JSON (Android). iOS push also needs APP_VERSION (not a secret). APP_IDENTIFIER defaults to the app's bundle id and package name.
# iOS push also sends the App Review contact (APP_REVIEW_FIRST_NAME, _LAST_NAME, _EMAIL, _PHONE) and sign-in
# (APP_REVIEW_DEMO_USER, _DEMO_PASSWORD) when they are set, each group all or none. They are kept out of the repo,
# which is public, and written only into the staged copy, which is deleted on exit.
set -euo pipefail

store_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
app_identifier="${APP_IDENTIFIER:-app.scribeworks.mobile}"

fail() {
  echo "push_listing: $*" >&2
  exit 1
}

require_secret() {
  local name="$1"
  [[ -n "${!name:-}" ]] || fail "Add the \`${name}\` repository secret first"
}

usage() {
  fail "usage: store/push_listing.sh <ios|android> <push|verify|submit>"
}

[[ $# -eq 2 ]] || usage
platform="$1"
mode="$2"
[[ "$platform" == ios || "$platform" == android ]] || usage
[[ "$mode" == push || "$mode" == verify || "$mode" == submit ]] || usage

# Not a secret: the version string deliver creates or renames the Prepare for Submission version to.
if [[ "$platform $mode" == "ios push" ]]; then
  [[ -n "${APP_VERSION:-}" ]] || fail "Set APP_VERSION first (the app version, as store/app_version.py --print gives it)"
fi

case "$platform" in
  ios)
    require_secret ASC_API_KEY_ID
    require_secret ASC_API_KEY_ISSUER_ID
    require_secret ASC_API_KEY_P8
    ;;
  android)
    require_secret GOOGLE_PLAY_SERVICE_ACCOUNT_JSON
    ;;
esac

if [[ "$platform $mode" == "android submit" ]]; then
  play_track="${PLAY_TRACK:-}"
  play_status="${PLAY_RELEASE_STATUS:-}"
  [[ "$play_track" == alpha || "$play_track" == production ]] || fail "PLAY_TRACK must be alpha or production"
  [[ "$play_status" == completed || "$play_status" == draft ]] || fail "PLAY_RELEASE_STATUS must be completed or draft"
fi

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
export BUNDLE_GEMFILE="$store_dir/Gemfile"
# A runner's system gem folder may not be writable, so fastlane installs under a folder of ours.
export BUNDLE_PATH="${RUNNER_TEMP:-$work}/store-bundle"
bundle install --quiet

stage_and_check() {
  python3 -I "$store_dir/stage_images.py" --store "$store_dir" --out "$work/staged"
  python3 -I "$store_dir/check_listing.py" "$work/staged"
}

# Writes one group of App Review secrets as deliver's review_information/<name>.txt files: all set, or none.
#   review_group <label> <SECRET:file>...
review_group() {
  local label="$1" pair name
  shift
  local missing=() present=0
  for pair in "$@"; do
    name="${pair%%:*}"
    if [[ -n "${!name:-}" ]]; then present=$((present + 1)); else missing+=("$name"); fi
  done
  if (( present == 0 )); then
    return 0
  fi
  if (( ${#missing[@]} > 0 )); then
    fail "Set all of the App Review $label secrets or none; missing ${missing[*]}"
  fi
  for pair in "$@"; do
    name="${pair%%:*}"
    printf '%s' "${!name}" > "$work/staged/ios/metadata/review_information/${pair#*:}.txt"
  done
}

review_secrets() {
  review_group contact APP_REVIEW_FIRST_NAME:first_name APP_REVIEW_LAST_NAME:last_name \
    APP_REVIEW_EMAIL:email_address APP_REVIEW_PHONE:phone_number
  review_group sign-in APP_REVIEW_DEMO_USER:demo_user APP_REVIEW_DEMO_PASSWORD:demo_password
}

# The keys are written owner-only.
umask 077

ios_key() {
  # fastlane reads the App Store Connect key as a JSON file; the secret is the .p8 text.
  python3 -I - "$work/asc_key.json" <<'PY'
import json, os, sys
with open(sys.argv[1], "w") as f:
    json.dump({"key_id": os.environ["ASC_API_KEY_ID"], "issuer_id": os.environ["ASC_API_KEY_ISSUER_ID"],
               "key": os.environ["ASC_API_KEY_P8"], "in_house": False}, f)
PY
}

play_key() {
  printf '%s' "$GOOGLE_PLAY_SERVICE_ACCOUNT_JSON" > "$work/play_key.json"
}

play_skips=(--skip_upload_apk true --skip_upload_aab true --skip_upload_changelogs true)

# The newest version code on the internal track, or nothing when the track has no release. supply ties a listing upload
# to one release of --track even with changelogs skipped, and without --version_code it stops with "More than one release
# found in this track" once internal holds more than one (every push to main adds one). The listing itself is the app's,
# so any internal release will do.
internal_version_code() {
  local out
  out="$(bundle exec fastlane run google_play_track_version_codes json_key:"$work/play_key.json" \
    package_name:"$app_identifier" track:internal 2>&1)" || { printf '%s\n' "$out" >&2; fail "Could not read the internal track's version codes"; }
  # fastlane prints "Result: [12, 13]", possibly coloured.
  printf '%s\n' "$out" | sed 's/\x1b\[[0-9;]*m//g' | sed -n 's/.*Result: \[\(.*\)\].*/\1/p' | tail -1 \
    | tr ',' '\n' | tr -dc '0-9\n' | sed '/^$/d' | sort -n | tail -1
}

# Sets release to (--version_code <newest internal>), or to nothing when internal is empty. Runs in this shell, so a
# failed lookup stops the script.
release=()
play_release() {
  local code
  code="$(internal_version_code)"
  [[ -z "$code" ]] || release=(--version_code "$code")
}

if [[ "$platform" == ios ]]; then
  ios_key
  case "$mode" in
    push)
      stage_and_check
      review_secrets
      # deliver asks "No deliver configuration found ... setup deliver?" unless the current directory has a Deliverfile
      # or a metadata/ folder (--metadata_path doesn't count), and a non-interactive run crashes on the question. The
      # staged ios/ folder has metadata/, so run from there; every path here is absolute.
      cd "$work/staged/ios"
      bundle exec fastlane deliver --api_key_path "$work/asc_key.json" --app_identifier "$app_identifier" \
        --metadata_path "$work/staged/ios/metadata" --screenshots_path "$work/staged/ios/screenshots" \
        --app_rating_config_path "$work/staged/ios/age_rating.json" \
        --skip_binary_upload true --automatic_release false --submit_for_review false \
        --app_version "$APP_VERSION" \
        --overwrite_screenshots true --force true \
        --precheck_include_in_app_purchases false
      ;;
    verify)
      bundle exec fastlane deliver download_metadata --api_key_path "$work/asc_key.json" \
        --app_identifier "$app_identifier" --metadata_path "$work/current" --force true
      ;;
    submit)
      # submit_build, not plain deliver: plain deliver asks the same setup question (see push) and crashes.
      bundle exec fastlane deliver submit_build --api_key_path "$work/asc_key.json" --app_identifier "$app_identifier" \
        --skip_metadata true --skip_screenshots true --skip_binary_upload true \
        --build_number latest --submit_for_review true --automatic_release false --force true \
        --precheck_include_in_app_purchases false \
        --submission_information '{"export_compliance_uses_encryption": false, "add_id_info_uses_idfa": false}'
      ;;
  esac
else
  play_key
  case "$mode" in
    push)
      stage_and_check
      play_release
      bundle exec fastlane supply --json_key "$work/play_key.json" --package_name "$app_identifier" \
        --track internal "${release[@]}" --metadata_path "$work/staged/android/metadata" "${play_skips[@]}"
      ;;
    verify)
      stage_and_check
      play_release
      bundle exec fastlane supply --json_key "$work/play_key.json" --package_name "$app_identifier" \
        --track internal "${release[@]}" --metadata_path "$work/staged/android/metadata" "${play_skips[@]}" --validate_only true
      ;;
    submit)
      bundle exec fastlane supply --json_key "$work/play_key.json" --package_name "$app_identifier" \
        --track internal --track_promote_to "$play_track" --release_status completed --track_promote_release_status "$play_status" \
        --skip_upload_metadata true --skip_upload_images true --skip_upload_screenshots true "${play_skips[@]}"
      ;;
  esac
fi
