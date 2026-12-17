(function () {
  let seq = 0;
  const pending = new Map();
  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.__neeWallet !== 'response') return;
    const p = pending.get(e.data.id);
    if (!p) return;
    pending.delete(e.data.id);
    if (e.data.error) {
      const err = new Error(e.data.error.message || 'wallet error');
      err.code = e.data.error.code || -32603;
      p.reject(err);
    } else {
      p.resolve(e.data.result);
    }
  });
  const provider = {
    isMetaMask: true,
    isNeeWallet: true,
    request: ({ method, params }) => new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, { resolve, reject });
      window.postMessage({ __neeWallet: 'request', id, method, params: params || [] }, '*');
      setTimeout(() => {
        if (pending.has(id)) { pending.delete(id); reject(new Error('NEE Wallet timeout')); }
      }, 60000);
    }),
    on: () => {}, removeListener: () => {}, addListener: () => {},
    enable: () => provider.request({ method: 'eth_requestAccounts' }),
  };
  window.ethereum = provider;
  // EIP-6963 announcement
  const info = {
    uuid: 'nee-wallet-0001',
    name: 'NEE Wallet',
    icon: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAxMDAgMTAwIj48cmVjdCB3aWR0aD0iMTAwIiBoZWlnaHQ9IjEwMCIgZmlsbD0iIzExMSIvPjx0ZXh0IHg9IjUwIiB5PSI2NSIgZm9udC1zaXplPSI1MCIgdGV4dC1hbmNob3I9Im1pZGRsZSIgZmlsbD0iI2ZmZDcwMCI+TOE8L3RleHQ+PC9zdmc+',
    rdns: 'network.nee.wallet',
  };
  function announce() {
    window.dispatchEvent(new CustomEvent('eip6963:announceProvider', {
      detail: Object.freeze({ info, provider }),
    }));
  }
  window.addEventListener('eip6963:requestProvider', announce);
  announce();
})();
