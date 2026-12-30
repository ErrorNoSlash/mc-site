"""python3 assets/og.py makes site/images/og-image.png, the picture of a shared link (1200 x 630).

Needs Playwright with Chromium: pip install playwright && playwright install chromium
"""

import functools
import http.server
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

SITE = Path(__file__).parent.parent / "site"
ADDRESS = "mc.errornoslash.be"
LINE = "Java + Bedrock, ask to join"

# only the meadow and the logo, with the address under it
STYLE = """
.sheet > *:not(.meadow, .logo, .share), .cursor-dot, .cursor-bar { display: none !important; }
.sheet .logo { position: absolute !important; inset: 70px 0 auto !important; margin: 0 auto !important; transform: scale(1.35); transform-origin: 50% 0; }
.share { position: absolute; inset: auto 0 58px; display: grid; justify-items: center; gap: 14px; font-family: Minecraft; color: #fff; text-shadow: 3px 3px 0 #0009; }
.share b { padding: 16px 34px 14px; background: #0c0d12e6; border: 4px solid #000; box-shadow: inset 0 0 0 3px #ffffff40; font-size: 44px; font-weight: 400; }
.share span { padding: 10px 18px 8px; background: #0c0d12b0; font-size: 27px; }
"""
SHARE = """([address, line]) => {
    const share = document.createElement("div");
    share.className = "share";
    share.innerHTML = `<b>${address}</b><span>${line}</span>`;
    document.querySelector(".sheet").append(share);
}"""


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=SITE))
threading.Thread(target=server.serve_forever, daemon=True).start()
with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1200, "height": 630})
    page.goto(f"http://127.0.0.1:{server.server_port}/index.html")
    page.wait_for_timeout(15000)
    page.add_style_tag(content=STYLE)
    page.evaluate(SHARE, [ADDRESS, LINE])
    page.wait_for_timeout(1200)
    page.screenshot(path=SITE / "images" / "og-image.png")
    browser.close()
print("ok")
