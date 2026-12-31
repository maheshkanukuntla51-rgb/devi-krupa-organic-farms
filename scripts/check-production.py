"""Read-only check. Print page labels only, including on failures."""
import concurrent.futures
import json
from pathlib import Path
import re
import subprocess
import sys
import time

SITE = "https://devikrupaorganicfarm.netlify.app/"
SUPABASE = "https://vtvephfhepofkqvvsjwz.supabase.co"
FILES = {
    "index.html": [b"productGrid", b"pwa.js"],
    "register.html": [b'id="registrationForm"', b"save_prelaunch_registration", b'id="maps"'],
    "account.html": [b'id="signup"', b'id="login"'],
    "owner.html": [b"owner-app.js", b'id="tab-ops"'],
    "delivery.html": [b"delivery-app.js", b'id="authorized"'],
    "release.json": [],
}

def read(url, headers=()):
    # Fixed destinations only. Do not follow redirects or log response bodies.
    cmd = ["curl", "--silent", "--fail", "--proto", "=https", "--max-time", "15",
           "--max-filesize", "1048576", "--write-out", "%{http_code}"]
    for h in headers:
        cmd.extend(["--header", h])
    result = subprocess.run([*cmd, url], capture_output=True, timeout=20)
    if result.returncode or not result.stdout.endswith(b"200"):
        raise ValueError("Response unavailable")
    return result.stdout[:-3]

def check(name):
    if name == "public settings":
        source = Path(__file__).resolve().parents[1].joinpath("farm-core.js").read_text()
        key = re.search(r"sb_publishable_[a-zA-Z0-9_-]+", source)
        if not key:
            return False
        data = json.loads(read(SUPABASE + "/rest/v1/settings?id=eq.1&select=registration_open,ordering_open", ["apikey: " + key[0]]))
        return isinstance(data, list) and len(data) == 1 and all(
            isinstance(data[0].get(k), bool) for k in ("registration_open", "ordering_open"))
    data = read(SITE + name)
    if name == "release.json":
        release = json.loads(data)
        return release.get("contract") == "farm-v5" and bool(re.fullmatch(r"[0-9a-f]{40}", release.get("sha", "")))
    return b"<html" in data.lower() and all(token in data for token in FILES[name])

def observed(label):
    try:
        return bool(check(label))
    except (ValueError, KeyError, TypeError, AttributeError, OSError, subprocess.SubprocessError):
        return False

def main():
    pending = [*FILES, "public settings"]
    for attempt in range(2):
        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
            pending = [name for name, ok in zip(pending, pool.map(observed, pending)) if not ok]
        if not pending:
            print("Passed five production pages, the release marker and the public database read.")
            return 0
        if not attempt:
            time.sleep(15)
    print("Failed twice on " + ", ".join(pending), file=sys.stderr)
    return 1

if __name__ == "__main__":
    sys.exit(main())
