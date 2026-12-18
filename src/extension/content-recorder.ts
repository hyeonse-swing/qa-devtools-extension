(() => {
  const win = window as unknown as Record<string, unknown>;
  if (win.__ihyeonQaRecorderInstalled) return;
  win.__ihyeonQaRecorderInstalled = true;

  const chromeApi = (globalThis as unknown as { chrome?: any }).chrome;

  let recording = false;
  let pickingAssertion = false;
  let watchingErrors = false;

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
    return `${location.pathname}${location.search}${location.hash}`;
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

  function snapshotElement(el: Element | null) {
    if (!el) return null;
    const htmlEl = el as HTMLElement;
    const labelText = resolveLabelText(htmlEl);
    return {
      tagName: htmlEl.tagName.toLowerCase(),
      testId: htmlEl.getAttribute('data-testid') ?? htmlEl.getAttribute('data-test-id'),
      role: htmlEl.getAttribute('role'),
      ariaLabel: htmlEl.getAttribute('aria-label'),
      labelText,
      text: (htmlEl.innerText || htmlEl.textContent || '').trim().slice(0, 120),
      placeholder: htmlEl.getAttribute('placeholder'),
      inputType: htmlEl.getAttribute('type'),
      nameAttr: htmlEl.getAttribute('name'),
      autocomplete: htmlEl.getAttribute('autocomplete'),
      cssSelector: buildCssSelector(htmlEl),
    };
  }

  function emit(msg: unknown) {
    try {
      chromeApi?.runtime?.sendMessage?.(msg);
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

  function patchHistoryMethod(method: 'pushState' | 'replaceState') {
    const original = history[method];
    if (typeof original !== 'function') return;
    history[method] = function patchedHistoryMethod(
      this: History,
      ...args: Parameters<History['pushState']>
    ) {
      const result = original.apply(this, args);
      checkRoute();
      return result;
    } as History[typeof method];
  }

  patchHistoryMethod('pushState');
  patchHistoryMethod('replaceState');
  window.addEventListener('popstate', checkRoute);
  window.addEventListener('hashchange', checkRoute);

  document.addEventListener(
    'click',
    ev => {
      if (!recording && !pickingAssertion) return;
      const target = resolveClickTarget(ev, pickingAssertion);
      const snap = snapshotElement(target);
      if (!snap) return;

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
        return;
      }

      emit({ type: 'qa:recorded-event', event: { kind: 'click', target: snap, timestamp: Date.now() } });
      setTimeout(checkRoute, 50);
    },
    true,
  );

  document.addEventListener(
    'input',
    ev => {
      if (!recording) return;
      const el = resolveInputTarget(ev);
      if (!el) return;
      const snap = snapshotElement(el);
      if (!snap) return;
      emit({ type: 'qa:recorded-event', event: { kind: 'fill', target: snap, value: el.value, timestamp: Date.now() } });
    },
    true,
  );

  window.addEventListener('message', ev => {
    if (ev.source !== window || !ev.data || typeof ev.data !== 'object') return;
    if (ev.data.__ihyeonQaRouteChange === true) {
      checkRoute();
      return;
    }
    if (ev.data.__ihyeonQaTap === true) {
      if (!watchingErrors) return;
      emit({ type: 'qa:captured-error', error: ev.data.payload });
    }
  });

  chromeApi?.runtime?.onMessage?.addListener?.((msg: any) => {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'qa:recorder-start') {
      recording = true;
      lastPath = currentRoutePath();
      emit({ type: 'qa:recorded-event', event: { kind: 'navigate', path: lastPath, timestamp: Date.now() } });
    } else if (msg.type === 'qa:recorder-stop') {
      recording = false;
      pickingAssertion = false;
    } else if (msg.type === 'qa:toggle-picker') {
      pickingAssertion = Boolean(msg.enabled);
    } else if (msg.type === 'qa:errors-start') {
      watchingErrors = true;
    } else if (msg.type === 'qa:errors-stop') {
      watchingErrors = false;
    }
  });
})();
