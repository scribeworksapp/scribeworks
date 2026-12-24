"""Runs inside the demo image (Playwright and Chromium, network off): opens the listening page from file://, checks it, writes /out/<mode>-result.json.
Usage: demo-python listen_browser.py <mode> <page path> <out dir> [shot.png]. Modes: main, after (the same browser profile again, after the page was rebuilt), tabs.
Not a test by itself; test_listen.py starts it. The browser profile is kept in <out dir>/profile-<mode family> so answers survive between runs."""
import json
import sys

from playwright.sync_api import sync_playwright

mode, page_path, out = sys.argv[1], sys.argv[2], sys.argv[3]
shot = sys.argv[4] if len(sys.argv) > 4 else None
profile = out + ("/profile-tabs" if mode == "tabs" else "/profile")
result = {}


def download(pg, name):
    with pg.expect_download() as d:
        pg.click("#save")
    d.value.save_as(f"{out}/{name}")
    return d.value.suggested_filename


with sync_playwright() as p:
    ctx = p.chromium.launch_persistent_context(profile, args=["--autoplay-policy=no-user-gesture-required"], accept_downloads=True,
                                               viewport={"width": 900, "height": 700})
    ctx.set_offline(True)
    pg = ctx.pages[0] if ctx.pages else ctx.new_page()
    requests, errors = [], []
    pg.on("request", lambda r: requests.append(r.url))
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("file://" + page_path)
    result["left_at_start"] = pg.inner_text("#left")
    result["where"] = pg.inner_text("#where")
    if mode == "main":
        result["shows_line"] = pg.inner_text("#line") if pg.query_selector("#line") else None
        result["shows_clean"] = pg.inner_text("#clean") if pg.query_selector("#clean") else None
        result["markup_elements_in_line"] = pg.evaluate("document.querySelectorAll('#line img, #line b, #line script').length")
        result["markup_ran"] = pg.evaluate("window.__x === 1")
        pg.keyboard.press("Space")  # a clip plays
        pg.wait_for_timeout(600)
        result["play_label"] = pg.inner_text("#play")
        result["play_error"] = pg.inner_text("#saved")
        result["clips_requested"] = [u.rsplit("/", 1)[-1] for u in requests if u.endswith(".wav")]
        pg.keyboard.press("Space")
        result["label_after_stop"] = pg.inner_text("#play")
        for _ in range(4):  # a key held down: the first press answers, the repeats do nothing
            pg.keyboard.down("1")
        pg.keyboard.up("1")
        result["left_after_held_key"] = pg.inner_text("#left")
        pg.keyboard.press("3")
        pg.keyboard.press("2")  # the last one
        result["left_when_done"] = pg.inner_text("#left")
        result["done_line"] = pg.inner_text("#done") if pg.query_selector("#done") else None
        result["position_when_done"] = pg.inner_text(".card .meta")
        pg.keyboard.press("1")  # a deliberate press on the item it stayed on
        result["position_after_extra_press"] = pg.inner_text(".card .meta")
        pg.reload()
        result["left_after_reload"] = pg.inner_text("#left")
        result["position_after_reload"] = pg.inner_text(".card .meta")
        if shot:
            pg.screenshot(path=shot)
        result["download_name"] = download(pg, "labels.json")
    elif mode == "after":
        result["changed_note"] = pg.inner_text("#changed") if pg.query_selector("#changed") else None
        result["answered_marks"] = pg.evaluate("[...document.querySelectorAll('.answers .on')].length")
        pg.click("#prev")
        pg.click("#prev")
        result["position_a"] = pg.inner_text(".card .meta")
        result["a_marked"] = pg.evaluate("[...document.querySelectorAll('.answers .on')].map(b => b.dataset.answer)")
        for _ in range(4):  # Back has focus; a held Space must not press it again
            pg.keyboard.down("Space")
        pg.keyboard.up("Space")
        pg.keyboard.press("Space")  # stop the clip again
        # a repeated Space is cancelled too (else the focused button is pressed again), and it does nothing else
        result["repeat_space_prevented"] = pg.evaluate("""() => { const e = new KeyboardEvent("keydown", {key: " ", repeat: true, cancelable: true, bubbles: true});
            document.dispatchEvent(e); return e.defaultPrevented; }""")
        result["position_after_repeat_space"] = pg.inner_text(".card .meta")
        result["position_after_held_space"] = pg.inner_text(".card .meta")
        result["download_name"] = download(pg, "labels-after.json")
    elif mode == "tabs":
        pg2 = ctx.new_page()
        pg2.on("pageerror", lambda e: errors.append(str(e)))
        pg2.goto("file://" + page_path)
        pg2.click("#next")  # tab two is on the second item before tab one answers anything
        pg.bring_to_front()
        pg.keyboard.press("1")  # tab one answers the first item
        pg2.bring_to_front()
        pg2.keyboard.press("2")  # tab two answers the second, with no redraw in between
        result["download_name"] = download(pg2, "labels-tabs.json")
    result["requests"] = [u for u in requests if not u.startswith("file://")]
    result["page_errors"] = errors
    ctx.close()
json.dump(result, open(f"{out}/{mode}-result.json", "w"))
