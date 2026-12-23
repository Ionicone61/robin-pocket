#!/usr/bin/env python3
"""Rewrite robin-pocket.html's CSP so only its own <script> and <style> may run. Run after every edit."""
import base64, hashlib, pathlib, re

PAGE = pathlib.Path(__file__).resolve().parent.parent / "robin-pocket.html"


def sha(s):
    return "'sha256-" + base64.b64encode(hashlib.sha256(s.encode()).digest()).decode() + "'"


def main():
    text = PAGE.read_text()
    script = re.search(r"<script>(.*?)</script>", text, re.S).group(1)
    style = re.search(r"<style>(.*?)</style>", text, re.S).group(1)
    csp = (f"default-src 'none'; script-src {sha(script)}; style-src {sha(style)}; "
           "img-src 'self' data: blob:; connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'")
    text = re.sub(r'(http-equiv="Content-Security-Policy" content=")[^"]*(")', lambda m: m.group(1) + csp + m.group(2), text)
    PAGE.write_text(text)
    print("CSP updated")


if __name__ == "__main__":
    main()
