"""Runs inside the demo image (Playwright and Chromium, network off): opens the listening page from file://, checks it, writes /out/result.json.
Usage: demo-python listen_browser.py <page path> <out dir> [shot.png]. Not a test by itself; test_listen.py starts it."""
import json
import sys

from playwright.sync_api import sync_playwright

page_path, out = sys.argv[1], sys.argv[2]
shot = sys.argv[3] if len(sys.argv) > 3 else None
result = {}
with sync_playwright() as p:
    browser = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
    ctx = browser.new_context(accept_downloads=True, viewport={"width": 900, "height": 700})
    ctx.set_offline(True)
    pg = ctx.new_page()
    requests, errors = [], []
    pg.on("request", lambda r: requests.append(r.url))
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("file://" + page_path)
    result["left_at_start"] = pg.inner_text("#left")
    result["shows_line"] = pg.inner_text("#line") if pg.query_selector("#line") else None
    result["shows_clean"] = pg.inner_text("#clean") if pg.query_selector("#clean") else None
    # a clip plays: the audio element moves forward
    pg.keyboard.press("Space")
    pg.wait_for_timeout(600)
    result["play_label"] = pg.inner_text("#play")
    result["play_error"] = pg.inner_text("#saved")
    result["clips_requested"] = [u.rsplit("/", 1)[-1] for u in requests if u.endswith(".wav")]
    pg.keyboard.press("Space")
    result["label_after_stop"] = pg.inner_text("#play")
    # answer the first item with key 1, the second with 3
    pg.keyboard.press("1")
    pg.keyboard.press("3")
    result["left_after_two"] = pg.inner_text("#left")
    pg.reload()
    result["left_after_reload"] = pg.inner_text("#left")
    if shot:
        pg.screenshot(path=shot)
    with pg.expect_download() as d:
        pg.click("#save")
    d.value.save_as(out + "/labels.json")
    result["download_name"] = d.value.suggested_filename
    result["requests"] = [u for u in requests if not u.startswith("file://")]
    result["page_errors"] = errors
    browser.close()
json.dump(result, open(out + "/result.json", "w"))
