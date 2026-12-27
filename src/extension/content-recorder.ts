(() => {
  const win = window as unknown as Record<string, unknown>;
  if (win.__ihyeonQaRecorderInstalled) return;
  win.__ihyeonQaRecorderInstalled = true;

  const extApi =
    (globalThis as unknown as { browser?: any; chrome?: any }).browser ??
    (globalThis as unknown as { chrome?: any }).chrome;

  let recording = false;
  let pickingAssertion = false;
  let watchingErrors = false;
  let includeRecorderDetails = false;
  let includeErrorDetails = false;
  let recorderListeners: AbortController | null = null;
  let errorListener: AbortController | null = null;
  let routeTimer: ReturnType<typeof setTimeout> | null = null;

  const INTERACTIVE_SELECTOR =
    'button, a, input, select, textarea, summary, [data-testid], [data-test-id], [role]:not([role="presentation"]):not([role="none"])';
  const ASSERTION_PREFER_SELECTOR =
    '[data-testid], [data-test-id], [role]:not([role="presentation"]):not([role="none"])';
  const NON_TEXT_INPUT_TYPES = new Set([
    'checkbox',
    'radio',
    'button',
    'submit',
    'reset',
    'image',
    'file',
  ]);

  function currentRoutePath(): string {
    return includeRecorderDetails ? `${location.pathname}${location.search}${location.hash}` : location.pathname;
  }

  let lastPath = currentRoutePath();

  function escapeCssIdent(value: string): string {
    if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
      return CSS.escape(value);
    }
    return value.replace(/[^a-zA-Z0-9_-]/g, '\\$&');
  }

  function escapeAttrValue(value: string): string {
    return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  }

  function getEventElementPath(ev: Event): Element[] {
    if (typeof ev.composedPath === 'function') {
      const rawPath = ev.composedPath();
      const elements: Element[] = [];
      for (const node of rawPath) {
        if (node instanceof Element) {
          elements.push(node);
        }
      }
      if (elements.length > 0) return elements;
    }

    if (ev.target instanceof Element) {
      return [ev.target];
    }
    if (ev.target && typeof ev.target === 'object' && 'parentElement' in ev.target) {
      const parent = (ev.target as Node).parentElement;
      if (parent instanceof Element) return [parent];
    }
    return [];
  }

  function resolveClickTarget(ev: Event, forAssertion: boolean): Element | null {
    const path = getEventElementPath(ev);
    if (path.length === 0) return null;

    if (forAssertion) {
      const deepest = path[0];
      const deepestRoot = deepest.getRootNode();
      for (const el of path) {
        if (el.getRootNode() !== deepestRoot) break;
        if (el.matches(ASSERTION_PREFER_SELECTOR)) return el;
      }
      return deepest;
    }

    for (const el of path) {
      if (el.matches(INTERACTIVE_SELECTOR)) {
        return el;
      }
    }

    return path[0].closest(INTERACTIVE_SELECTOR) ?? path[0];
  }

  function resolveInputTarget(ev: Event): HTMLInputElement | HTMLTextAreaElement | null {
    const path = getEventElementPath(ev);
    for (const el of path) {
      const tag = el.tagName.toLowerCase();
      if (tag === 'textarea' && typeof (el as HTMLTextAreaElement).value === 'string') {
        return el as HTMLTextAreaElement;
      }
      if (tag === 'input' && typeof (el as HTMLInputElement).value === 'string') {
        const inputType = (el.getAttribute('type') ?? 'text').toLowerCase();
        if (NON_TEXT_INPUT_TYPES.has(inputType)) return null;
        return el as HTMLInputElement;
      }
    }
    return null;
  }

  function resolveSelectTarget(ev: Event): HTMLSelectElement | null {
    const path = getEventElementPath(ev);
    for (const el of path) {
      if (el.tagName.toLowerCase() === 'select' && typeof (el as HTMLSelectElement).value === 'string') {
        return el as HTMLSelectElement;
      }
    }
    return null;
  }

  function isLabelForwardingToToggleControl(ev: Event): boolean {
    const path = getEventElementPath(ev);
    for (const el of path) {
      const tag = el.tagName.toLowerCase();
      if (tag === 'input' || tag === 'button' || tag === 'a' || tag === 'select' || tag === 'textarea') {
        return false;
      }
      if (tag === 'label') {
        const control = (el as HTMLLabelElement).control;
        if (control && control.tagName.toLowerCase() === 'input') {
          const inputType = (control.getAttribute('type') ?? 'text').toLowerCase();
          return inputType === 'checkbox' || inputType === 'radio';
        }
        return false;
      }
    }
    return false;
  }

  function resolveLabelText(htmlEl: HTMLElement): string {
    const root = htmlEl.getRootNode();
    const queryRoot: ParentNode =
      root instanceof ShadowRoot || root instanceof Document ? root : document;

    const labelledBy = htmlEl.getAttribute('aria-labelledby');
    if (labelledBy) {
      const combined = labelledBy
        .trim()
        .split(/\s+/)
        .map(id => queryRoot.querySelector(`#${escapeCssIdent(id)}`)?.textContent?.trim() ?? '')
        .filter(Boolean)
        .join(' ');
      if (combined) return combined;
    }

    if (htmlEl.id) {
      const lbl = queryRoot.querySelector(`label[for="${escapeCssIdent(htmlEl.id)}"]`);
      if (lbl) {
        const text = lbl.textContent?.trim() ?? '';
        if (text) return text;
      }
    }

    const parentLabel = htmlEl.closest('label');
    if (parentLabel) {
      const text = parentLabel.textContent?.trim() ?? '';
      if (text) return text;
    }

    return '';
  }

  function buildLocalCssSelector(el: Element, root: ParentNode): string {
    const tag = el.tagName.toLowerCase();
    if (el.id) {
      const idSel = `#${escapeCssIdent(el.id)}`;
      try {
        if (root.querySelectorAll(idSel).length === 1) return idSel;
      } catch {
        return idSel;
      }
    }

    const nameAttr = el.getAttribute('name');
    if (nameAttr) {
      const nameSel = `${tag}[name="${escapeAttrValue(nameAttr)}"]`;
      try {
        if (root.querySelectorAll(nameSel).length === 1) return nameSel;
      } catch {
        // Fallback to structural selector
      }
    }

    const parts: string[] = [];
    let current: Element | null = el;
    let depth = 0;

    while (current && depth < 5) {
      const curTag = current.tagName.toLowerCase();
      if (curTag === 'html' || curTag === 'body') break;

      if (current.id) {
        parts.unshift(`#${escapeCssIdent(current.id)}`);
        break;
      }

      let segment = curTag;
      const classList = Array.from(current.classList)
        .filter(cls => /^[a-zA-Z_-][a-zA-Z0-9_-]*$/.test(cls))
        .slice(0, 2);
      if (classList.length > 0) {
        segment += classList.map(cls => `.${escapeCssIdent(cls)}`).join('');
      }

      const parent: Element | null = current.parentElement;
      if (parent) {
        const sameTagSiblings = Array.from(parent.children).filter(
          child => child.tagName === current!.tagName,
        );
        if (sameTagSiblings.length > 1) {
          const index = sameTagSiblings.indexOf(current) + 1;
          segment += `:nth-of-type(${index})`;
        }
      }

      parts.unshift(segment);
      const candidate = parts.join(' > ');
      try {
        if (root.querySelectorAll(candidate).length === 1) {
          return candidate;
        }
      } catch {
        // Continue climbing ancestors
      }

      current = parent;
      depth += 1;
    }

    return parts.join(' > ') || tag;
  }

  function buildCssSelector(el: Element): string {
    const chain: string[] = [];
    let current: Element | null = el;
    let guard = 0;

    while (current && guard < 8) {
      const rootNode = current.getRootNode();
      const queryRoot: ParentNode =
        rootNode instanceof ShadowRoot || rootNode instanceof Document ? rootNode : document;
      chain.unshift(buildLocalCssSelector(current, queryRoot));
      if (rootNode instanceof ShadowRoot && rootNode.host instanceof Element) {
        current = rootNode.host;
        guard += 1;
      } else {
        break;
      }
    }

    return chain.join(' ');
  }

  function buildStructuralSelector(element: Element): string {
    const parts: string[] = [];
    let current: Element | null = element;
    while (current && parts.length < 32) {
      const tag = current.localName;
      let index = 1;
      let sibling = current.previousElementSibling;
      while (sibling) {
        if (sibling.localName === tag) index += 1;
        sibling = sibling.previousElementSibling;
      }
      parts.unshift(`${tag}:nth-of-type(${index})`);
      const root = current.getRootNode();
      current = current.parentElement ?? (root instanceof ShadowRoot ? root.host : null);
    }
    return parts.join(' ');
  }

  function snapshotElement(el: Element | null) {
    if (!el) return null;
    const htmlEl = el as HTMLElement;
    const tagName = htmlEl.tagName.toLowerCase();
    if (!includeRecorderDetails) {
      return { tagName, structuralSelector: buildStructuralSelector(el), text: undefined };
    }
    const labelText = resolveLabelText(htmlEl);
    const rawText =
      tagName === 'select' || tagName === 'input' || tagName === 'textarea'
        ? ''
        : (htmlEl.innerText || htmlEl.textContent || '').trim().slice(0, 120);
    return {
      tagName,
      testId: htmlEl.getAttribute('data-testid') ?? htmlEl.getAttribute('data-test-id'),
      role: htmlEl.getAttribute('role'),
      ariaLabel: htmlEl.getAttribute('aria-label'),
      labelText,
      text: rawText,
      placeholder: htmlEl.getAttribute('placeholder'),
      inputType: htmlEl.getAttribute('type'),
      nameAttr: htmlEl.getAttribute('name'),
      autocomplete: htmlEl.getAttribute('autocomplete'),
      cssSelector: buildCssSelector(htmlEl),
    };
  }

  function emit(msg: unknown) {
    try {
      Promise.resolve(extApi?.runtime?.sendMessage?.(msg)).catch(() => {});
    } catch {
      // Extension context may have reloaded
    }
  }

  function checkRoute() {
    if (!recording) return;
    const nextPath = currentRoutePath();
    if (nextPath !== lastPath) {
      lastPath = nextPath;
      emit({
        type: 'qa:recorded-event',
        event: { kind: 'navigate', path: nextPath, timestamp: Date.now() },
      });
    }
  }

  function patchHistoryMethod(method: 'pushState' | 'replaceState', signal: AbortSignal) {
    const original = history[method];
    if (typeof original !== 'function') return;
    const wrapped = function patchedHistoryMethod(
      this: History,
      ...args: Parameters<History['pushState']>
    ) {
      const result = original.apply(this, args);
      if (!signal.aborted) checkRoute();
      return result;
    } as History[typeof method];
    history[method] = wrapped;
    signal.addEventListener('abort', () => {
      if (history[method] === wrapped) history[method] = original;
    }, { once: true });
  }

  function scheduleRouteCheck() {
    if (routeTimer !== null) clearTimeout(routeTimer);
    routeTimer = setTimeout(() => {
      routeTimer = null;
      checkRoute();
    }, 50);
  }

  function attachRecorderListeners(signal: AbortSignal) {
    patchHistoryMethod('pushState', signal);
    patchHistoryMethod('replaceState', signal);
    window.addEventListener('popstate', checkRoute, { signal });
    window.addEventListener('hashchange', checkRoute, { signal });
    window.addEventListener('message', ev => {
      if (ev.source === window && ev.data?.__ihyeonQaRouteChange === true) checkRoute();
    }, { signal });

    document.addEventListener(
      'click',
      ev => {
        if (!recording && !pickingAssertion) return;
        const target = resolveClickTarget(ev, pickingAssertion);
        const snap = snapshotElement(target);
        if (!snap) return;

        if (!pickingAssertion && isLabelForwardingToToggleControl(ev)) {
          // Browser will synthesize a click on the associated checkbox/radio control
          return;
        }

        if (pickingAssertion) {
          ev.preventDefault();
          ev.stopPropagation();
          pickingAssertion = false;
          const text = snap.text;
          emit({
            type: 'qa:recorded-event',
            event: text
              ? { kind: 'assertText', target: snap, expected: text, match: 'contains', timestamp: Date.now() }
              : { kind: 'assertVisible', target: snap, visible: true, timestamp: Date.now() },
          });
          emit({ type: 'qa:picker-done' });
          updateListeners();
          return;
        }

        if (snap.tagName === 'select' || snap.tagName === 'option') {
          // Native <select> interactions are recorded cleanly via the change event
          return;
        }

        emit({ type: 'qa:recorded-event', event: { kind: 'click', target: snap, timestamp: Date.now() } });
        scheduleRouteCheck();
      },
      { capture: true, signal },
    );

    document.addEventListener(
      'input',
      ev => {
        if (!recording) return;
        const selectEl = resolveSelectTarget(ev);
        if (selectEl) {
          // <select> fires composed `input` across Shadow DOM boundaries (`change` is non-composed)
          const snap = snapshotElement(selectEl);
          if (!snap) return;
          emit({
            type: 'qa:recorded-event',
            event: { kind: 'select', target: snap, value: includeRecorderDetails ? selectEl.value : '', timestamp: Date.now() },
          });
          return;
        }
        const el = resolveInputTarget(ev);
        if (!el) return;
        const snap = snapshotElement(el);
        if (!snap) return;
        emit({ type: 'qa:recorded-event', event: { kind: 'fill', target: snap, value: includeRecorderDetails && !(el instanceof HTMLInputElement && el.type === 'password') ? el.value : '', timestamp: Date.now() } });
      },
      { capture: true, signal },
    );

    document.addEventListener(
      'change',
      ev => {
        if (!recording) return;
        const selectEl = resolveSelectTarget(ev);
        if (!selectEl) return;
        const snap = snapshotElement(selectEl);
        if (!snap) return;
        emit({
          type: 'qa:recorded-event',
          event: { kind: 'select', target: snap, value: includeRecorderDetails ? selectEl.value : '', timestamp: Date.now() },
        });
      },
      { capture: true, signal },
    );

    document.addEventListener(
      'keydown',
      ev => {
        if (!recording || pickingAssertion) return;
        if (ev.key !== 'Enter' || ev.isComposing || ev.repeat) return;
        if (ev.shiftKey || ev.ctrlKey || ev.altKey || ev.metaKey) return;
        const el = resolveInputTarget(ev);
        if (!el || el.tagName.toLowerCase() !== 'input') return;
        const snap = snapshotElement(el);
        if (!snap) return;
        emit({
          type: 'qa:recorded-event',
          event: { kind: 'press', target: snap, key: 'Enter', timestamp: Date.now() },
        });
        scheduleRouteCheck();
      },
      { capture: true, signal },
    );

  }

  const onMessage = (msg: any) => {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'qa:recorder-start') {
      recording = true;
      includeRecorderDetails = msg.includeDetails === true;
      lastPath = currentRoutePath();
      emit({ type: 'qa:recorded-event', event: { kind: 'navigate', path: lastPath, timestamp: Date.now() } });
    } else if (msg.type === 'qa:recorder-stop') {
      recording = false;
      pickingAssertion = false;
    } else if (msg.type === 'qa:toggle-picker') {
      pickingAssertion = msg.enabled === true;
      if (!recording) includeRecorderDetails = msg.includeDetails === true;
    } else if (msg.type === 'qa:errors-start') {
      watchingErrors = true;
      includeErrorDetails = msg.includeDetails === true;
    } else if (msg.type === 'qa:errors-stop') {
      watchingErrors = false;
    } else if (msg.type === 'qa:stop-all') {
      recording = false;
      pickingAssertion = false;
      watchingErrors = false;
    }
    updateListeners();
  };

  function updateListeners() {
    if (recording || pickingAssertion) {
      if (!recorderListeners) {
        recorderListeners = new AbortController();
        attachRecorderListeners(recorderListeners.signal);
      }
    } else {
      recorderListeners?.abort();
      recorderListeners = null;
      if (routeTimer !== null) clearTimeout(routeTimer);
      routeTimer = null;
    }

    if (watchingErrors) {
      if (!errorListener) {
        errorListener = new AbortController();
        window.addEventListener('message', ev => {
          if (ev.source !== window || ev.data?.__ihyeonQaTap !== true) return;
          const payload = ev.data.payload;
          if (!payload || typeof payload !== 'object') return;
          if (includeErrorDetails) {
            emit({ type: 'qa:captured-error', error: payload });
            return;
          }
          function origin(value: unknown) {
            try {
              return typeof value === 'string' ? new URL(value).origin : undefined;
            } catch {
              return undefined;
            }
          }
          emit({
            type: 'qa:captured-error',
            error: {
              type: payload.type,
              method: payload.method,
              statusCode: payload.statusCode,
              requestUrl: origin(payload.requestUrl),
              pageUrl: origin(payload.pageUrl),
            },
          });
        }, { signal: errorListener.signal });
      }
    } else {
      errorListener?.abort();
      errorListener = null;
    }

    if (!recorderListeners && !errorListener) {
      extApi?.runtime?.onMessage?.removeListener?.(onMessage);
      window.removeEventListener('pagehide', stopOnPageHide);
      delete win.__ihyeonQaRecorderInstalled;
    }
  }

  function stopOnPageHide() {
    onMessage({ type: 'qa:stop-all' });
  }

  window.addEventListener('pagehide', stopOnPageHide, { once: true });
  extApi?.runtime?.onMessage?.addListener?.(onMessage);
})();
