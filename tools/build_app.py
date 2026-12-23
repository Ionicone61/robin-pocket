#!/usr/bin/env python3
"""Build the installable Robin into app/: robin-pocket.html becomes app/robin, any other robin-*.html its own folder.

Edits to the page reach phones only after this is run and the folder is served over HTTPS. Usage: python3 -I tools/build_app.py
"""
import hashlib, importlib.util, io, json, pathlib, subprocess

HERE = pathlib.Path(__file__).resolve().parent.parent
COPIES = {"robin" if p.stem == "robin-pocket" else p.stem: p.name for p in sorted(HERE.glob("robin-*.html"))}


def art():
    spec = importlib.util.spec_from_file_location("robin_art", HERE / "art" / "robin_art.py")
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def icon(size, pad):
    """Robin's face on the app's dark background. pad keeps it inside Android's round crop."""
    a = art()
    x, y, w, h = map(float, a.FACE_VIEWBOX.split())
    box = f"{x - w * pad} {y - h * pad} {w * (1 + 2 * pad)} {h * (1 + 2 * pad)}"
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{box}"><rect x="-500" y="-500" width="2000" height="2000" '
           f'fill="#1c283d"/><svg x="{x}" y="{y}" width="{w}" height="{h}" viewBox="{a.FACE_VIEWBOX}">{a.face_parts()}</svg></svg>')
    return subprocess.run(["rsvg-convert", "-w", str(size), "-h", str(size)], input=svg.encode(), capture_output=True, check=True).stdout


def main():
    icons = {"icon-192.png": icon(192, 0.06), "icon-512.png": icon(512, 0.06), "icon-mask.png": icon(512, 0.22)}
    sw = (HERE / "tools" / "sw.js").read_text()
    for name, src in COPIES.items():
        manifest = json.dumps({"id": f"/{name}/", "name": "Robin", "short_name": "Robin", "start_url": "./", "scope": "./",
            "display": "standalone", "orientation": "portrait", "background_color": "#0b111a", "theme_color": "#0b111a",
            "icons": [{"src": "icon-192.png", "sizes": "192x192", "type": "image/png"},
                      {"src": "icon-512.png", "sizes": "512x512", "type": "image/png"},
                      {"src": "icon-mask.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable"}]}, indent=1)
        page = (HERE / src).read_text()
        mark = '<span id="robinVersion">dev</span>'
        assert page.count(mark) == 1, "version mark missing"
        h = hashlib.sha256()
        for part in [page.encode(), manifest.encode(), sw.encode(), *icons.values()]:
            h.update(part)
        version = h.hexdigest()[:8]
        out = HERE / "app" / name
        out.mkdir(parents=True, exist_ok=True)
        files = {"index.html": page.replace(mark, mark.replace("dev", version)).encode(), "manifest.webmanifest": manifest.encode(),
                 **icons, "sw.js": sw.replace("@VERSION@", version).encode()}
        for f, data in files.items():     # sw.js last: a phone checking mid-build must not save half a build
            (out / f).write_bytes(data)
        print(name, version)


if __name__ == "__main__":
    main()
