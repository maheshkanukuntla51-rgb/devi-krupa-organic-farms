"""Send local Chromium push events through the built worker. Capture the
notification display call so tests never send a message to staff or show a
desktop alert. Requires a production build in dist and Playwright Chromium.
"""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json
import os
import threading
import time

from playwright.sync_api import sync_playwright

DIST = Path(__file__).resolve().parents[1] / "dist"


class LocalHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def exercise_worker(context, origin):
    page = context.new_page()
    dev = context.new_cdp_session(page)
    registrations = {}

    def registered(info):
        for registration in info["registrations"]:
            registrations[registration["scopeURL"]] = registration["registrationId"]

    dev.on("ServiceWorker.workerRegistrationUpdated", registered)
    dev.send("ServiceWorker.enable")
    page.goto(origin + "/offline.html")
    page.evaluate("""async () => {
      await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
    }""")
    worker = context.service_workers[0]
    worker.evaluate("""() => {
      self.shown = [];
      self.registration.showNotification = async (title, options) => {
        self.shown.push({title, ...options});
      };
    }""")

    def push(data):
        dev.send("ServiceWorker.deliverPushMessage", {
            "origin": origin,
            "registrationId": registrations[origin + "/"],
            "data": json.dumps(data),
        })

    push({"role": "customer", "test": True})
    for role in ("owner", "delivery"):
        for test in (False, True):
            tag = ("dko-test-" if test else "dko-") + role
            push({"role": role, "test": test, "name": "Private customer", "phone": "NONPUBLIC"})
            deadline = time.monotonic() + 6
            while time.monotonic() < deadline:
                item = worker.evaluate("tag => self.shown.find(n => n.tag === tag)", tag)
                if item:
                    break
                time.sleep(0.1)
            assert item, tag
            assert item["title"] == "Devi Krupa · " + role.title() + " Desk"
            assert ("Test alert" in item["body"]) == test
            assert item["icon"] == origin + "/assets/install/" + role + "-192.png"
            assert item["data"] == {"role": role}
            assert "Private customer" not in str(item) and "NONPUBLIC" not in str(item)
    assert worker.evaluate("self.shown.length") == 4
    print("PASS local worker delivery, separate test tags, lock screen privacy and role filtering")


with ThreadingHTTPServer(("127.0.0.1", 0), partial(LocalHandler, directory=str(DIST))) as httpd:
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),
                                         args=["--no-sandbox", "--disable-gpu"])
            ctx = browser.new_context()
            ctx.route("https://**/*", lambda route: route.abort())
            exercise_worker(ctx, f"http://127.0.0.1:{httpd.server_port}")
            browser.close()
    finally:
        httpd.shutdown()
