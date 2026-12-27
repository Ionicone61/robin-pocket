#!/usr/bin/env python3
"""Robin Pocket checks: pure JS tests in headless Chromium, static rules, CSP hashes.

Usage: python3 -I run_tests.py [--only pure|static|csp|browser|mesh|setup|phone]
"""
import base64, hashlib, html, json, pathlib, re, subprocess, sys, tempfile

HERE = pathlib.Path(__file__).resolve().parent
PAGE = HERE.parent / "robin-pocket.html"


def blocks(text, tag):
    return re.findall(rf"<{tag}>(.*?)</{tag}>", text, re.S)


def check_pure(text):
    scripts = blocks(text, "script")
    m = re.search(r"// PURE-BEGIN\n(.*?)// PURE-END", scripts[0] if scripts else "", re.S)
    if not m:
        return ["pure: no PURE-BEGIN/PURE-END block in the page script"]
    tests = (HERE / "pure_tests.js").read_text()
    with tempfile.TemporaryDirectory() as d:
        t = pathlib.Path(d) / "t.html"
        t.write_text(f"<!DOCTYPE html><pre id=out>NOT RUN</pre><script>{m.group(1)}</script><script>{tests}</script>")
        try:
            r = subprocess.run(["chromium", "--headless=new", "--no-sandbox", "--disable-gpu",
                                "--user-data-dir=" + d + "/prof", "--dump-dom", t.as_uri()],
                               capture_output=True, text=True, timeout=60)
        except subprocess.TimeoutExpired:
            return ["pure: tests hung (timeout)"]
    out = re.search(r'<pre id="out">(.*?)</pre>', r.stdout, re.S)
    body = html.unescape(out.group(1)) if out else "no output"
    print(body)
    return [] if re.search(r"^ALL \d+ PASSED$", body, re.M) else ["pure: tests failed"]


def check_static(text):
    errs = []
    for bad in ["data-real", "maximum-scale", "user-scalable=no", "onclick=", "onchange=",
                "unsafe-inline", "MS-8849", "555-0199", "AIR-GAP READY", "VAULT SYNCED",
                "IndexedDB", "Offline Mesh", "0 EXIF BYTES", "fetch(", "XMLHttpRequest"]:
        if bad in text:
            errs.append(f"static: forbidden text present: {bad!r}")
    for need in ['id="robinFace"', 'id="sosHold"', 'id="sosOverlay"', 'id="navOverlay"', 'id="dashLive"',
                 'id="trackBtn"', 'rel="icon"', 'id="radioCard"', 'id="radioOverlay"', 'id="meshAlarm"', 'id="phoneOverlay"', 'repeat(5, 1fr)', 'id="scriptBlocked"', 'type="application/json" id="robin-data"', "Follow evacuation orders"]:
        if need not in text:
            errs.append(f"static: missing {need!r}")
    if "Tornado / Hurricane" in text:
        errs.append("static: hurricane shares the tornado steps")
    if re.search(r"innerHTML\s*=\s*`", text):
        errs.append("static: innerHTML from a template string")
    if len(blocks(text, "script")) != 1 or len(blocks(text, "style")) != 1:
        errs.append("static: expected exactly one <script> and one <style>")
    return errs


def check_data_edit(text, sample="1-800-222-1222"):
    """Details are edited by hand; that must not break the CSP."""
    edited = text.replace(sample, sample + " edited", 1)
    if edited == text:
        return ["data-edit: sample value not found"]
    return ["data-edit: editing a detail breaks the CSP: " + e for e in check_csp(edited)]


def check_browser(text):
    """Load the real page: no CSP violations, script ran, no stale location shown."""
    with tempfile.TemporaryDirectory() as d:
        t = pathlib.Path(d) / "robin.html"
        t.write_text(text)
        r = subprocess.run(["chromium", "--headless=new", "--no-sandbox", "--disable-gpu", "--enable-logging=stderr",
                            "--v=0", "--user-data-dir=" + d + "/prof", "--dump-dom", t.as_uri()],
                           capture_output=True, text=True, timeout=60)
    dom, errs = r.stdout, []
    if re.search(r"Content Security Policy|Uncaught", r.stderr):
        errs.append("browser: CSP violation or script error in the log")
    if not re.search(r'id="scriptBlocked"[^>]*class="[^"]*hidden', dom) and not re.search(r'class="[^"]*hidden[^"]*"[^>]*id="scriptBlocked"', dom):
        errs.append("browser: 'script blocked' banner still showing (script did not run)")
    if 'id="gpsCoords">No fix yet<' not in dom:
        errs.append("browser: GPS box should say 'No fix yet' before a fix")
    if 'id="tab-home" class="tab-view active"' not in dom:
        errs.append("browser: HOME should be the first screen")
    if not re.search(r'id="robinTip" class="robin-tip"', dom) or "Hold the red button" not in dom:
        errs.append("browser: Robin's first tip should show on first load")
    if "<use href=\"#robinFace\"" not in dom:
        errs.append("browser: Robin face badge missing")
    if "Blood Type" not in dom:
        errs.append("browser: ICE cards did not render")
    return errs


def mesh_page(text, no_bt=False):
    """Temp copy of the page with the fake radio + probe loaded first (CSP meta removed in the copy only)."""
    text = re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]*>', "", with_data(text, BUILT_IN))
    fake = (HERE / "fake_radio.js").read_text()
    probe = (HERE / "mesh_probe.js").read_text()
    pre = ("<script>window.__noBluetooth = true;</script>" if no_bt else "") + f"<script>{fake}</script><script>{probe}</script>"
    i = text.index("<script>\n")
    return text[:i] + pre + text[i:]


def run_mesh(text, no_bt=False):
    with tempfile.TemporaryDirectory() as d:
        t = pathlib.Path(d) / "robin.html"
        t.write_text(mesh_page(text, no_bt))
        r = subprocess.run(["chromium", "--headless=new", "--no-sandbox", "--disable-gpu", "--enable-logging=stderr",
                            "--v=0", "--virtual-time-budget=2400000", "--window-size=390,844",
                            "--user-data-dir=" + d + "/prof", "--dump-dom", t.as_uri()],
                           capture_output=True, text=True, timeout=400)
    m = re.search(r'<pre id="mesh">(.*?)</pre>', r.stdout, re.S)
    errs = []
    if re.search(r"Uncaught", r.stderr):
        errs.append("mesh: script error in the log: " + "; ".join(re.findall(r"Uncaught[^\n]*", r.stderr))[:400])
    if not m:
        return errs + ["mesh: probe wrote no result"]
    for name, good, detail in json.loads(html.unescape(m.group(1))):
        print(("ok   " if good else "FAIL ") + name + ("" if good or not detail else ": " + detail))
        if not good:
            errs.append("mesh: " + name)
    return errs


DATA = re.compile(r'(<script type="application/json" id="robin-data">\n)(.*?)(\n</script>)', re.S)
EMPTY = {"store": "robin.public.v1", "household": {"poison": "1-800-222-1222"}}
BUILT_IN = {"lead": {"title": "Built In", "who": "", "alert": {"text": "None", "verify": True}, "blood": {"text": "A+", "verify": True}, "rally": ""},
            "household": {"clinic": {"text": "Old clinic", "verify": True}, "poison": "", "water": "", "breaker": ""}, "roadside": "",
            "sos_contacts": [], "mesh": {"me": "Sam", "partner": "Alex", "partner_node": ""}, "places": [], "radio": []}


def with_data(text, data):
    return DATA.sub(lambda m: m[1] + json.dumps(data) + m[3], text, count=1)


def check_setup(text):
    """Welcome, details form and backups, on an empty copy and on one with built-in details. Each loads twice in one profile."""
    errs = []
    for copy, data in (("public", EMPTY), ("family", BUILT_IN)):
        page = re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]*>', "", with_data(text, data))
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as d:
            t = pathlib.Path(d) / "robin.html"
            for n in (1, 2):
                pre = f"<script>window.__setup = {json.dumps({'copy': copy, 'pass': n})};</script><script>{(HERE / 'setup_probe.js').read_text()}</script>"
                i = page.index("<script>\n")
                t.write_text(page[:i] + pre + page[i:])
                r = subprocess.run(["chromium", "--headless=new", "--no-sandbox", "--disable-gpu", "--virtual-time-budget=30000", "--window-size=390,844",
                                    "--user-data-dir=" + d + "/prof", "--dump-dom", t.as_uri()], capture_output=True, text=True, timeout=60)
                m = re.search(r'<pre id="setup">(.*?)</pre>', r.stdout, re.S)
                rows = json.loads(html.unescape(m[1])) if m else [[f"{copy} {n}: probe wrote no result", False, ""]]
                for name, good, detail in rows:
                    print(("ok   " if good else "FAIL ") + name + ("" if good else ": " + detail[:300]))
                    errs += [] if good else ["setup: " + name]
    return errs


def check_phone(text):
    """Check my phone and the phone-trouble steps, loaded twice in one profile."""
    errs, page = [], re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]*>', "", with_data(text, EMPTY))
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as d:
        t = pathlib.Path(d) / "robin.html"
        for n in (1, 2):
            i = page.index("<script>\n")
            t.write_text(page[:i] + f"<script>window.__phone = {n};</script><script>{(HERE / 'phone_probe.js').read_text()}</script>" + page[i:])
            r = subprocess.run(["chromium", "--headless=new", "--no-sandbox", "--disable-gpu", "--window-size=390,844",
                                "--user-data-dir=" + d + "/prof", "--dump-dom", t.as_uri()], capture_output=True, text=True, timeout=60)
            m = re.search(r'<pre id="phone">(.*?)</pre>', r.stdout, re.S)
            for name, good, detail in json.loads(html.unescape(m[1])) if m else [[f"phone {n}: probe wrote no result", False, ""]]:
                print(("ok   " if good else "FAIL ") + name + ("" if good else ": " + detail[:300]))
                errs += [] if good else ["phone: " + name]
    return errs


def check_mesh(text):
    return run_mesh(text) + run_mesh(text, no_bt=True)


def sha(s):
    return "'sha256-" + base64.b64encode(hashlib.sha256(s.encode()).digest()).decode() + "'"


def check_csp(text):
    m = re.search(r'http-equiv="Content-Security-Policy" content="([^"]*)"', text)
    if not m:
        return ["csp: no CSP meta"]
    csp, errs = m.group(1), []
    for tag in ("script", "style"):
        for b in blocks(text, tag):
            if sha(b) not in csp:
                errs.append(f"csp: {tag} hash missing or stale (run tools/csp_hash.py)")
    if "connect-src 'self'" not in csp:
        errs.append("csp: connect-src 'self' missing")
    return errs


def main():
    only = sys.argv[2] if len(sys.argv) > 2 and sys.argv[1] == "--only" else None
    text = PAGE.read_text()
    errs = []
    if only in (None, "pure"):
        errs += check_pure(text)
    if only in (None, "static"):
        errs += check_static(text)
    if only in (None, "csp"):
        errs += check_csp(text)
        errs += check_data_edit(text)
    if only in (None, "browser"):
        errs += check_browser(text)
    if only in (None, "mesh"):
        errs += check_mesh(text)
    if only in (None, "setup"):
        errs += check_setup(text)
    if only in (None, "phone"):
        errs += check_phone(text)
    for e in errs:
        print("FAIL", e)
    print("RESULT:", "FAIL" if errs else "OK")
    sys.exit(1 if errs else 0)


if __name__ == "__main__":
    main()
