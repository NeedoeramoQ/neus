import sys, os, random, time
from playwright.sync_api import sync_playwright

EXT = "/home/hatch/workspace/neus/nee-wallet-ext"
LOGDIR = "/home/hatch/workspace/neus/logs"
PROFILE = "/home/hatch/workspace/neus/.elyon-chrome-profile"
CODEFILE = f"{LOGDIR}/elyon-code.txt"
MARKER = f"{LOGDIR}/elyon-code-waiting.txt"

def human_click(page, x, y):
    # wander toward target in steps, pause, click with slight offset
    page.mouse.move(x + random.uniform(-140, 140), y + random.uniform(-90, 90), steps=random.randint(8, 16))
    page.wait_for_timeout(random.randint(250, 700))
    page.mouse.move(x + random.uniform(-3, 3), y + random.uniform(-3, 3), steps=random.randint(10, 20))
    page.wait_for_timeout(random.randint(200, 600))
    page.mouse.down(); page.wait_for_timeout(random.randint(60, 140)); page.mouse.up()
    page.wait_for_timeout(random.randint(1800, 3200))

with sync_playwright() as p:
    ctx = p.chromium.launch_persistent_context(
        PROFILE,
        executable_path="/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome",
        headless=False,
        ignore_default_args=["--enable-automation"],
        args=["--no-sandbox",
              "--disable-blink-features=AutomationControlled",
              "--no-first-run", "--no-default-browser-check",
              "--lang=en-US",
              "--proxy-bypass-list=127.0.0.1;localhost",
              f"--disable-extensions-except={EXT}", f"--load-extension={EXT}"],
        proxy={"server": "http://127.0.0.1:8899"},
        ignore_https_errors=True,
        user_agent="Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36",
        locale="en-US",
        timezone_id="Asia/Jakarta",
        viewport={"width": 1440, "height": 900})
    page = ctx.pages[0] if ctx.pages else ctx.new_page()
    page.goto("https://airdrop.elyon.network/", wait_until="domcontentloaded", timeout=60000)
    page.wait_for_timeout(6000)
    print("loaded", page.title(), page.url, flush=True)
    print("ethereum:", page.evaluate("() => !!(window.ethereum && window.ethereum.isNeeWallet)"), flush=True)
    print("webdriver:", page.evaluate("() => navigator.webdriver"), flush=True)
    print("ua:", page.evaluate("() => navigator.userAgent"), flush=True)
    print("READY", flush=True)
    for line in sys.stdin:
        line = line.rstrip("\n")
        parts = line.split(" ", 2)
        cmd = parts[0] if parts else ""
        try:
            if cmd == "shot":
                name = parts[1] if len(parts) > 1 else "elyon-alt-shot"
                page.screenshot(path=f"{LOGDIR}/{name}.png"); print("shot saved", name, flush=True)
            elif cmd == "text":
                print(page.inner_text("body")[:6000], flush=True)
            elif cmd == "url":
                print(page.url, page.title(), flush=True)
            elif cmd == "inputs":
                print(page.evaluate("""() => {
                  const els=[...document.querySelectorAll('input,button,a,select,textarea')];
                  return els.map(e=>{const r=e.getBoundingClientRect();
                    return [e.tagName, e.type||'', e.placeholder||'', (e.innerText||e.value||'').slice(0,60).replace(/\\n/g,' '),
                      Math.round(r.x+r.width/2), Math.round(r.y+r.height/2), Math.round(r.width), Math.round(r.height),
                      e.disabled?'DISABLED':''].join(' | ')}).join('\\n')}"""), flush=True)
            elif cmd == "clicktext":
                loc = page.get_by_text(parts[1], exact=False).first
                box = loc.bounding_box(timeout=10000)
                human_click(page, box["x"] + box["width"]/2, box["y"] + box["height"]/2)
                print("clicked text", flush=True)
            elif cmd == "click":
                human_click(page, float(parts[1]), float(parts[2]))
                print("clicked xy", flush=True)
            elif cmd == "type":
                page.keyboard.type(parts[1] if len(parts) > 1 else "", delay=random.randint(70, 130))
                page.wait_for_timeout(900); print("typed", flush=True)
            elif cmd == "press":
                page.keyboard.press(parts[1]); page.wait_for_timeout(2500); print("pressed", flush=True)
            elif cmd == "fillmail":
                loc = page.locator("input[type='email'], input[placeholder*='mail' i], input[name*='mail' i]").first
                box = loc.bounding_box(timeout=8000)
                human_click(page, box["x"] + box["width"]/2, box["y"] + box["height"]/2)
                page.keyboard.press("Control+a"); page.wait_for_timeout(300)
                page.keyboard.type(parts[1], delay=random.randint(70, 120))
                page.wait_for_timeout(900); print("filled", loc.input_value(), flush=True)
            elif cmd == "drag":
                x1, y1, x2, y2 = [float(v) for v in (parts[1] + " " + parts[2]).split()]
                page.mouse.move(x1 - 60, y1 + 30, steps=12); page.wait_for_timeout(500)
                page.mouse.move(x1, y1, steps=10); page.wait_for_timeout(700)
                page.mouse.down(); page.wait_for_timeout(600)
                n = 50
                for i in range(1, n + 1):
                    t = i / n
                    ease = 1 - (1 - t) ** 2
                    page.mouse.move(x1 + (x2 - x1) * ease, y1 + (y2 - y1) * t + random.uniform(-1.5, 1.5))
                    page.wait_for_timeout(random.randint(30, 65))
                page.wait_for_timeout(800); page.mouse.up()
                page.wait_for_timeout(4500); print("dragged", flush=True)
            elif cmd == "wait":
                page.wait_for_timeout(int(parts[1]) * 1000); print("waited", flush=True)
            elif cmd == "marker":
                with open(MARKER, "w") as f:
                    f.write(f"activation code form/send ok {time.strftime('%Y-%m-%dT%H:%M:%S%z')} email needoeramoq@gmail.com\n")
                print("marker written", flush=True)
            elif cmd == "entercodefile":
                # poll up to 9 min for Nee's code, type it, delete file, never log it
                deadline = time.time() + 540
                code = None
                while time.time() < deadline:
                    if os.path.exists(CODEFILE):
                        with open(CODEFILE) as f:
                            code = f.read().strip()
                        if code:
                            break
                    page.wait_for_timeout(5000)
                if not code:
                    print("CODE_TIMEOUT", flush=True)
                else:
                    loc = page.locator("input[maxlength='6'], input[placeholder*='-' i]").first
                    box = loc.bounding_box(timeout=8000)
                    human_click(page, box["x"] + box["width"]/2, box["y"] + box["height"]/2)
                    page.keyboard.type(code, delay=random.randint(120, 220))
                    page.wait_for_timeout(1200)
                    try: os.remove(CODEFILE)
                    except OSError: pass
                    print("code entered (not logged)", flush=True)
            elif cmd == "eval":
                print(page.evaluate(line[5:]), flush=True)
            elif cmd == "quit":
                break
        except Exception as e:
            print("ERR", str(e)[:500], flush=True)
        print("READY", flush=True)
    ctx.close()
