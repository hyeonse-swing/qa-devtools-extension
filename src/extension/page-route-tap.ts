(() => {
  const key = '__ihyeonQaStopRouteTap';
  const win = window as unknown as Record<string, unknown>;
  if (typeof win[key] === 'function') return;
  const lifetime = new AbortController();

  function notifyRouteChange() {
    if (!lifetime.signal.aborted) {
      // The isolated recorder reads the URL under its own capture settings.
      window.postMessage({ __ihyeonQaRouteChange: true }, location.origin === 'null' ? '*' : location.origin);
    }
  }

  function wrapHistory(method: 'pushState' | 'replaceState') {
    const original = history[method];
    const wrapped = function wrappedHistory(
      this: History,
      ...args: Parameters<History['pushState']>
    ) {
      const result = original.apply(this, args);
      notifyRouteChange();
      return result;
    };
    history[method] = wrapped;
    lifetime.signal.addEventListener('abort', () => {
      if (history[method] === wrapped) history[method] = original;
    }, { once: true });
  }

  wrapHistory('pushState');
  wrapHistory('replaceState');
  window.addEventListener('popstate', notifyRouteChange, { signal: lifetime.signal });
  window.addEventListener('hashchange', notifyRouteChange, { signal: lifetime.signal });

  function stop() {
    lifetime.abort();
    delete win[key];
  }
  win[key] = stop;
  window.addEventListener('pagehide', stop, { once: true, signal: lifetime.signal });
})();
