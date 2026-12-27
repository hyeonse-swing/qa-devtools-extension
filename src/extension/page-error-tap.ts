(() => {
  const key = '__ihyeonQaErrorTap';
  const win = window as unknown as Record<string, unknown>;
  if (win[key]) return;
  const lifetime = new AbortController();
  let includeDetails = false;
  const options = { signal: lifetime.signal };

  function postError(payload: Record<string, unknown>) {
    if (lifetime.signal.aborted) return;
    try {
      window.postMessage({
        __ihyeonQaTap: true,
        payload: {
          ...payload,
          pageUrl: includeDetails ? location.origin + location.pathname : location.origin,
        },
      }, location.origin === 'null' ? '*' : location.origin);
    } catch {
      // Keep errors in the inspected page independent of capture.
    }
  }

  window.addEventListener('error', ev => {
    if (includeDetails) {
      postError({ type: 'javascript', message: ev.error?.message || ev.message, stack: ev.error?.stack });
    } else {
      postError({ type: 'javascript' });
    }
  }, options);

  window.addEventListener('unhandledrejection', ev => {
    if (includeDetails) {
      const reason = ev.reason;
      postError({
        type: 'promise',
        message: reason instanceof Error ? reason.message : String(reason ?? 'Unhandled promise rejection'),
        stack: reason instanceof Error ? reason.stack : undefined,
      });
    } else {
      postError({ type: 'promise' });
    }
  }, options);

  const originalConsoleError = console.error;
  const wrappedConsoleError = (...args: unknown[]) => {
    if (!lifetime.signal.aborted) {
      try {
        const message = includeDetails
          ? args.map(value => value instanceof Error ? value.message : typeof value === 'string' ? value : '[object]').join(' ')
          : undefined;
        postError({ type: 'console', message });
      } catch {
        // Logging on the inspected page remains available if collection fails.
      }
    }
    return originalConsoleError.apply(console, args);
  };
  console.error = wrappedConsoleError;

  const originalFetch = window.fetch;

  function reportFetch(input: RequestInfo | URL, init: RequestInit | undefined, statusCode?: number) {
    if (lifetime.signal.aborted) return;
    try {
      const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const url = new URL(raw, location.href);
      const requestUrl = includeDetails ? url.origin + url.pathname : url.origin;
      const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
      postError({ type: 'network', method, requestUrl, statusCode });
    } catch {
      postError({ type: 'network', statusCode });
    }
  }

  const wrappedFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    try {
      const response = await originalFetch.call(window, input, init);
      if (response.status >= 400) reportFetch(input, init, response.status);
      return response;
    } catch (error) {
      reportFetch(input, init);
      throw error;
    }
  };
  if (typeof originalFetch === 'function') window.fetch = wrappedFetch;

  function stop() {
    lifetime.abort();
    if (console.error === wrappedConsoleError) console.error = originalConsoleError;
    if (window.fetch === wrappedFetch) window.fetch = originalFetch;
    delete win[key];
  }

  win[key] = {
    configure(details: boolean) {
      includeDetails = details === true;
    },
    stop,
  };
  window.addEventListener('pagehide', stop, { once: true, signal: lifetime.signal });
})();
