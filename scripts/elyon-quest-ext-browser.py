import sys, os
from playwright.sync_api import sync_playwright

EXT = "/home/hatch/workspace/neus/nee-wallet-ext"
with sync_playwright() as p:
    ctx = p.chromium.launch_persistent_context(
        "/tmp/nee-wallet-profile",
        executable_path="/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome",
        headless=os.environ.get("HEADED") != "1",
        args=["--no-sandbox", "--proxy-bypass-list=127.0.0.1;localhost", f"--disable-extensions-except={EXT}", f"--load-extension={EXT}"],
        proxy={"server": "http://127.0.0.1:8899"},
        ignore_https_errors=True,
        viewport={"width": 1280, "height": 900})
    page = ctx.pages[0] if ctx.pages else ctx.new_page()
    page.goto("https://airdrop.elyon.network/", wait_until="domcontentloaded", timeout=60000)
    page.wait_for_timeout(4000)
    print("loaded", page.title(), page.url, flush=True)
    print("ethereum:", page.evaluate("() => !!(window.ethereum && window.ethereum.isNeeWallet)"), flush=True)
    print("READY", flush=True)
    for line in sys.stdin:
        parts = line.strip().split(" ", 2)
        cmd = parts[0] if parts else ""
        try:
            if cmd == "shot":
                page.screenshot(path="/tmp/elyon-shot.png"); print("shot saved", flush=True)
            elif cmd == "text":
                print(page.inner_text("body")[:5000], flush=True)
            elif cmd == "clicktext":
                page.get_by_text(parts[1], exact=False).first.click(timeout=10000)
                page.wait_for_timeout(4000); print("clicked", flush=True)
            elif cmd == "click":
                page.mouse.click(float(parts[1]), float(parts[2]))
                page.wait_for_timeout(2000); print("clicked xy", flush=True)
            elif cmd == "drag":
                import random
                x1, y1, x2, y2 = [float(v) for v in (parts[1] + " " + parts[2]).split()]
                page.mouse.move(x1 - 60, y1 + 30, steps=12); page.wait_for_timeout(400)
                page.mouse.move(x1, y1, steps=10); page.wait_for_timeout(600)
                page.mouse.down(); page.wait_for_timeout(500)
                n = 45
                for i in range(1, n + 1):
                    t = i / n
                    ease = 1 - (1 - t) ** 2
                    page.mouse.move(x1 + (x2 - x1) * ease, y1 + (y2 - y1) * t + random.uniform(-1.5, 1.5))
                    page.wait_for_timeout(random.randint(25, 60))
                page.wait_for_timeout(700); page.mouse.up()
                page.wait_for_timeout(4000); print("dragged", flush=True)
            elif cmd == "wait":
                page.wait_for_timeout(int(parts[1]) * 1000); print("waited", flush=True)
            elif cmd == "eval":
                print(page.evaluate(parts[1]), flush=True)
            elif cmd == "quit":
                break
        except Exception as e:
            print("ERR", str(e)[:400], flush=True)
        print("READY", flush=True)
    ctx.close()
