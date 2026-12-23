#!/usr/bin/env python3
"""Installed copies: open once from a local server, cut the server off, and check Robin still opens,
both in the same browser and after the browser is closed and started again. All copies run at once."""
import concurrent.futures, functools, http.server, json, pathlib, re, signal, subprocess, sys, tempfile, threading, time

APP = pathlib.Path(__file__).resolve().parent.parent / "app"
HARNESS = """<!DOCTYPE html><iframe id=f></iframe><script>
const f = document.getElementById("f"), wait = ms => new Promise(r => setTimeout(r, ms));
const open_ = u => new Promise(r => { f.onload = r; f.src = u; });
const txt = id => { const e = f.contentDocument && f.contentDocument.getElementById(id); return e ? e.textContent : ""; };
const see = async () => { for (let i = 0; i < 50 && !txt("robinVersion"); i++) await wait(100);
  return {version: txt("robinVersion"), ice: !!f.contentDocument && f.contentDocument.body.textContent.includes("Blood Type")}; };
(async () => {
  const out = {};
  if (START_OFF) out.restarted = (await open_("/NAME/"), await see());
  else {
    await open_("/NAME/");
    for (let i = 0; i < 150 && !txt("robinSaved"); i++) await wait(100);
    out.saved = txt("robinSaved");
    // a second copy on the same address must not clear this one
    const other = await navigator.serviceWorker.register("/OTHER/sw.js", {scope: "/OTHER/"});
    for (let i = 0; i < 100 && !(other.active && other.active.state === "activated"); i++) await wait(100);
    out.caches = (await caches.keys()).length;
    await fetch("/__off");
    await open_("/NAME/"); out.off = await see();
    await open_("/NAME/?x=1"); out.link = await see();
  }
  await fetch("/__report", {method: "POST", body: JSON.stringify(out)});
})();
</script>"""


OTHER = "second-copy"      # same files under another folder name


def session(name, prof, port, start_off):
    """One browser run. 'Off' means every request for Robin's files has its connection cut."""
    got, state = threading.Event(), {"off": start_off, "out": {}, "cut": 0}

    class H(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
        def reply(self, body=b"", kind="text/html"):
            self.send_response(200); self.send_header("Content-Type", kind); self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)
        def do_GET(self):
            if self.path == "/__harness":
                return self.reply(HARNESS.replace("NAME", name).replace("OTHER", OTHER).replace("START_OFF", str(start_off).lower()).encode())
            if self.path == "/__off":
                state["off"] = True
                return self.reply()
            if state["off"]:
                state["cut"] += 1; self.close_connection = True
                return self.connection.close()
            self.path = self.path.replace(f"/{OTHER}/", f"/{name}/")
            super().do_GET()
        def do_POST(self):
            state["out"] = json.loads(self.rfile.read(int(self.headers["Content-Length"]))); self.reply(); got.set()

    http.server.ThreadingHTTPServer.allow_reuse_address = True
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", port), functools.partial(H, directory=str(APP)))
    srv.handle_error = lambda *a: None
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    log = open(prof + f"/log{int(start_off)}", "w+")
    b = subprocess.Popen(["chromium", "--headless=new", "--no-sandbox", "--disable-gpu", "--enable-logging=stderr", "--v=0", "--remote-debugging-port=0",
                          "--user-data-dir=" + prof + "/p", f"http://127.0.0.1:{srv.server_port}/__harness"], stdout=log, stderr=log)
    got.wait(40)
    time.sleep(2)                       # let the browser write its storage to disk
    b.send_signal(signal.SIGTERM)
    try: b.wait(10)
    except subprocess.TimeoutExpired: b.kill(); b.wait()
    srv.shutdown(); srv.server_close()
    log.seek(0)
    return state["out"], srv.server_port, log.read()


def check(name):
    ver = re.search(r'id="robinVersion">(\w+)', (APP / name / "index.html").read_text())[1]
    good = {"version": ver, "ice": True}
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as prof:
        a, port, log = session(name, prof, 0, False)
        b, _, _ = session(name, prof, port, True)
    return [(name, "saves itself", "Saved on this phone" in a.get("saved", ""), a),
            (name, "a second copy on the same address keeps its own", a.get("caches") == 2, a),
            (name, "no CSP or script error", not re.search("Content Security Policy|Uncaught", log), ""),
            (name, "opens with the server off", a.get("off") == good, a),
            (name, "opens from a link with ?x", a.get("link") == good, a),
            (name, "opens after a browser restart, server off", b.get("restarted") == good, b)]


def main():
    with concurrent.futures.ThreadPoolExecutor() as ex:
        rows = [r for rs in ex.map(check, sorted(p.name for p in APP.iterdir())) for r in rs]
    for name, what, ok, detail in rows:
        print("ok  " if ok else "FAIL", name, what, "" if ok else detail)
    bad = not all(r[2] for r in rows)
    print("RESULT:", "FAIL" if bad else "OK")
    sys.exit(bad)


if __name__ == "__main__":
    main()
