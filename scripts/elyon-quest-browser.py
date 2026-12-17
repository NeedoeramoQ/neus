import sys, json, subprocess, time
from playwright.sync_api import sync_playwright

ADDR = "0x27F3f617C96ab12e13E71e3a7FC283EE8fCeF2a5"

def sign_message(msg_hex_or_text):
    # delegate signing to node helper; key never enters browser/page
    r = subprocess.run(
        ["node", "/home/hatch/workspace/neus/scripts/elyon-sign-helper.mjs"],
        input=msg_hex_or_text, capture_output=True, text=True, timeout=30,
        cwd="/home/hatch/workspace/neus")
    if r.returncode != 0:
        raise RuntimeError("sign helper failed: " + r.stderr[:300])
    return r.stdout.strip()

INIT = """
window.__neeBridge = async (method, params) => {
  return await window.__neeRequest(method, JSON.stringify(params || []));
};
window.ethereum = {
  isMetaMask: true,
  request: async ({method, params}) => {
    const out = await window.__neeBridge(method, params);
    const parsed = JSON.parse(out);
    if (parsed && parsed.__error) { const e = new Error(parsed.__error); e.code = parsed.__code || -32603; throw e; }
    return parsed;
  },
  on: () => {}, removeListener: () => {}, addListener: () => {},
};
"""

def handle_request(method, params_json):
    try:
        params = json.loads(params_json) if params_json else []
    except Exception:
        params = []
    print(f"[provider] {method} {str(params)[:200]}", flush=True)
    if method in ("eth_requestAccounts", "eth_accounts"):
        return json.dumps([ADDR])
    if method == "eth_chainId":
        return json.dumps("0x34e4b2e")  # 55452774
    if method == "net_version":
        return json.dumps("55452774")
    if method in ("wallet_switchEthereumChain", "wallet_addEthereumChain",
                  "wallet_requestPermissions", "wallet_watchAsset"):
        return json.dumps(None)
    if method == "personal_sign":
        msg = params[0]
        sig = sign_message(msg)
        print("[provider] signed login message", flush=True)
        return json.dumps(sig)
    if method == "eth_sign":
        sig = sign_message(params[1])
        return json.dumps(sig)
    if method == "eth_signTypedData_v4":
        return json.dumps({"__error": "typed data not supported by bridge", "__code": 4200})
    # read-only chain calls: proxy to Elyon testnet RPC
    import urllib.request
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params}).encode()
    req = urllib.request.Request("https://testnet.elyon.network/rpc", data=body,
                                 headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            data = json.loads(resp.read())
        if "error" in data:
            return json.dumps({"__error": str(data["error"])[:200], "__code": -32603})
        return json.dumps(data.get("result"))
    except Exception as e:
        return json.dumps({"__error": str(e)[:200], "__code": -32603})

with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path="/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome",
        headless=True,
        args=["--no-sandbox"],
        proxy={"server": "http://127.0.0.1:8899"})
    ctx = browser.new_context(ignore_https_errors=True, viewport={"width": 1280, "height": 900})
    page = ctx.new_page()
    page.expose_function("__neeRequest", handle_request)
    page.add_init_script(INIT)
    page.goto("https://airdrop.elyon.network/", wait_until="domcontentloaded", timeout=60000)
    page.wait_for_timeout(4000)
    print("loaded", page.title(), page.url, flush=True)
    print("READY", flush=True)
    for line in sys.stdin:
        parts = line.strip().split(" ", 2)
        cmd = parts[0] if parts else ""
        try:
            if cmd == "shot":
                page.screenshot(path="/tmp/elyon-shot.png")
                print("shot saved", flush=True)
            elif cmd == "text":
                print(page.inner_text("body")[:4000], flush=True)
            elif cmd == "clicktext":
                page.get_by_text(parts[1] if len(parts) > 1 else "", exact=False).first.click(timeout=10000)
                page.wait_for_timeout(3000)
                print("clicked", flush=True)
            elif cmd == "click":
                x, y = float(parts[1]), float(parts[2])
                page.mouse.click(x, y)
                page.wait_for_timeout(1500)
                print("clicked xy", flush=True)
            elif cmd == "wait":
                page.wait_for_timeout(int(parts[1]) * 1000)
                print("waited", flush=True)
            elif cmd == "eval":
                print(page.evaluate(parts[1] if len(parts) > 1 else "1"), flush=True)
            elif cmd == "quit":
                break
        except Exception as e:
            print("ERR", str(e)[:400], flush=True)
        print("READY", flush=True)
    browser.close()
