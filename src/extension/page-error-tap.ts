(() => {
  const win = window as unknown as Record<string, unknown>;
  if (win.__ihyeonQaErrorTapInstalled) return;
  win.__ihyeonQaErrorTapInstalled = true;

  function postError(payload: Record<string, unknown>) {
    try {
      window.postMessage({ __ihyeonQaTap: true, payload }, '*');
    } catch {
      // Ignore postMessage failure
    }
  }

  window.addEventListener('error', ev => {
    const err = ev.error as Error | undefined;
    postError({
      type: 'javascript',
      message: err?.message || ev.message || 'Unhandled script error',
      stack: err?.stack,
      pageUrl: location.href,
      occurredAt: new Date().toISOString(),
    });
  });

  window.addEventListener('unhandledrejection', ev => {
    const reason = ev.reason;
    const message = reason instanceof Error ? reason.message : String(reason ?? 'Unhandled promise rejection');
    const stack = reason instanceof Error ? reason.stack : undefined;
    postError({
      type: 'promise',
      message,
      stack,
      pageUrl: location.href,
      occurredAt: new Date().toISOString(),
    });
  });

  const originalConsoleError = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    try {
      const text = args.map(a => (a instanceof Error ? a.message : typeof a === 'string' ? a : JSON.stringify(a))).join(' ');
      postError({
        type: 'console',
        message: text || 'console.error called',
        pageUrl: location.href,
        occurredAt: new Date().toISOString(),
      });
    } catch {
      // Never disrupt host app logging
    }
    return originalConsoleError(...args);
  };

  if (typeof window.fetch === 'function') {
    const originalFetch = window.fetch.bind(window);
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const requestUrl = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
      try {
        const res = await originalFetch(input, init);
        if (res.status >= 400) {
          // Intentionally omit request bodies, headers, and cookies
          postError({
            type: 'network',
            message: `${method} ${requestUrl.split('?')[0]} failed (${res.status})`,
            statusCode: res.status,
            method,
            requestUrl,
            pageUrl: location.href,
            occurredAt: new Date().toISOString(),
          });
        }
        return res;
      } catch (err) {
        postError({
          type: 'network',
          message: `${method} ${requestUrl.split('?')[0]} network error: ${err instanceof Error ? err.message : String(err)}`,
          method,
          requestUrl,
          pageUrl: location.href,
          occurredAt: new Date().toISOString(),
        });
        throw err;
      }
    };
  }
})();

export {};
