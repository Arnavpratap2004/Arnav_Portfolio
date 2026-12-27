"""Package an already-built, verified static review for offline use (stdlib only)."""
from __future__ import annotations
import argparse
import hashlib
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED, ZipInfo

WINDOWS = """@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js 20.9 or newer is required. Nothing has been installed automatically.
  pause
  exit /b 1
)
echo Open http://127.0.0.1:4173/ in a browser after the address appears below.
node serve-static-review.mjs --directory site --port 4173
if errorlevel 1 pause
"""
MAC = """#!/bin/sh
set -eu
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  printf '%s\n' 'Install Node.js 20.9+ to run locally. Nothing was installed automatically.'
  exit 1
fi
printf '%s\n' 'Open http://127.0.0.1:4173/ after the server prints its address.'
exec node serve-static-review.mjs --directory site --port 4173
"""
def put(archive: ZipFile, name: str, content: bytes, mode: int=0o644) -> None:
    info=ZipInfo("Arnav-Portfolio-Preview/"+name,(2026,12,26,0,0,0))
    info.create_system=3
    info.external_attr=(0o100000|mode)<<16
    info.compress_type=ZIP_DEFLATED
    archive.writestr(info,content)

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("static",type=Path);p.add_argument("output",type=Path)
    p.add_argument("--source-revision",required=True)
    a=p.parse_args();root=a.static.resolve();out=a.output.resolve()
    if out.exists() or root in out.parents: p.error("Choose an unused output path outside the static build.")
    if len(a.source_revision)!=40 or any(c not in "0123456789abcdef" for c in a.source_revision): p.error("Pass the full source Git revision.")
    forbidden={"api",".env",".git",".openai",".next","node_modules","__portfolio-qa__",".local-portfolio-qa-only","capture-download.html"}
    html=(root/"index.html").read_text()
    if "noindex" not in html or "/Arnav_Resume.pdf" not in html or "/hero-portrait-arnav.png" not in html: p.error("Expected the verified, private original-design export.")
    files=sorted(root.rglob("*"))
    if any(f.is_symlink() or any(x in forbidden or x.startswith(".env") or (x.endswith(".html") and (x.startswith("policy-") or x.endswith("-audit.html"))) for x in f.relative_to(root).parts) for f in files): p.error("Preview contains a forbidden path.")
    server=Path(__file__).with_name("serve-static-review.mjs").read_bytes()
    # Diagnostics are intentionally not distributed; without --diagnostics the server
    # never serves a local test page and rejects all POST/API requests.
    readme=f"""ARNAV PRATAP — ORIGINAL PORTFOLIO · OFFLINE REVIEW

This is the compiled original design, not a new theme. No npm install, account, AI agent or
paid service is needed. Node.js 20.9 or newer must already be installed. The separate private
hosted preview is an alternative if you do not want to install Node.

1. Extract the ZIP, including its site/ directory. Do not open index.html directly.
2. Windows: double-click Start-Preview.cmd. macOS or Linux: open a terminal here and run
   sh Start-Preview.command. Or, on either, run:
      node serve-static-review.mjs --directory site --port 4173
3. Open http://127.0.0.1:4173/ on that same machine. Leave the terminal running; Ctrl+C stops it.
   If that port is occupied, substitute --port 4174 (and use that port in the browser).

The server binds only to loopback. No broker, mail provider, accounts, telemetry or wiring
for outgoing contact messages are present. The contact button opens an UNSENT draft in
your own email client; GitHub/LinkedIn links can open external sites only when you click them.
All original artwork and the résumé are in the ZIP. Offline browsing cannot make external
project links or your email service available.

Source code revision: {a.source_revision}
For editing, use the separate SOURCE archive, not generated files under site/.
"""
    with ZipFile(out,"x",compression=ZIP_DEFLATED,compresslevel=5) as archive:
        put(archive,"START-HERE.txt",readme.encode("utf-8"))
        put(archive,"Start-Preview.cmd",WINDOWS.replace("\n","\r\n").encode("ascii"))
        put(archive,"Start-Preview.command",MAC.encode("utf-8"),0o755)
        put(archive,"serve-static-review.mjs",server)
        for f in files:
            if f.is_file(): put(archive,"site/"+f.relative_to(root).as_posix(),f.read_bytes())
    with ZipFile(out) as archive:
        if archive.testzip(): raise RuntimeError("ZIP integrity check failed")
        assert archive.read("Arnav-Portfolio-Preview/serve-static-review.mjs")==server
        assert archive.read("Arnav-Portfolio-Preview/site/index.html")==(root/"index.html").read_bytes()
        assert archive.getinfo("Arnav-Portfolio-Preview/Start-Preview.command").external_attr>>16 &0o111
        count=len(archive.namelist())
    print(f"{out.name}: {count} files, {out.stat().st_size} bytes, SHA256 {hashlib.sha256(out.read_bytes()).hexdigest()}")
if __name__=="__main__": main()
