(function () {
  const s = document.createElement('script');
  s.src = chrome.runtime.getURL('inject.js');
  (document.head || document.documentElement).appendChild(s);
  s.onload = () => s.remove();

  window.addEventListener('message', async (e) => {
    if (e.source !== window || !e.data || e.data.__neeWallet !== 'request') return;
    const { id, method, params } = e.data;
    try {
      const resp = await chrome.runtime.sendMessage({ type: 'nee-request', method, params });
      window.postMessage({ __neeWallet: 'response', id, result: resp.result, error: resp.error }, '*');
    } catch (err) {
      window.postMessage({ __neeWallet: 'response', id, error: { message: String(err), code: -32603 } }, '*');
    }
  });
})();
