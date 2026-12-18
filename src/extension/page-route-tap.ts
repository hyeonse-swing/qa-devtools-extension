(() => {
  const win = window as unknown as Record<string, unknown>;
  if (win.__ihyeonQaRouteTapInstalled) return;
  win.__ihyeonQaRouteTapInstalled = true;

  function notifyRouteChange() {
    try {
      window.postMessage(
        {
          __ihyeonQaRouteChange: true,
          path: `${location.pathname}${location.search}${location.hash}`,
        },
        '*',
      );
    } catch {
      // Ignore postMessage failure
    }
  }

  function wrapHistory(method: 'pushState' | 'replaceState') {
    const original = history[method];
    if (typeof original !== 'function') return;
    history[method] = function wrappedHistory(
      this: History,
      ...args: Parameters<History['pushState']>
    ) {
      const result = original.apply(this, args);
      notifyRouteChange();
      return result;
    } as History[typeof method];
  }

  wrapHistory('pushState');
  wrapHistory('replaceState');
  window.addEventListener('popstate', notifyRouteChange);
  window.addEventListener('hashchange', notifyRouteChange);
})();
