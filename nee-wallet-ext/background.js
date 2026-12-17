chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.type !== 'nee-request') return;
  fetch('http://127.0.0.1:8791/rpc', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ method: msg.method, params: msg.params || [] }),
  })
    .then(r => r.json())
    .then(data => sendResponse(data))
    .catch(err => sendResponse({ error: { message: 'local signer unreachable: ' + err, code: -32603 } }));
  return true; // async response
});
