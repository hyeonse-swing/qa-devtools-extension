declare const chrome: any;

(() => {
  const win = window as unknown as Record<string, unknown>;
  if (win.__ihyeonQaRecorderInstalled) return;
  win.__ihyeonQaRecorderInstalled = true;

  let recording = false;
  let pickingAssertion = false;
  let watchingErrors = false;
  let lastPath = `${location.pathname}${location.search}`;

  function snapshotElement(el: Element | null) {
    if (!el) return null;
    const htmlEl = el as HTMLElement;
    let labelText = '';
    if (htmlEl.id) {
      const lbl = document.querySelector(`label[for="${CSS.escape(htmlEl.id)}"]`);
      if (lbl) labelText = lbl.textContent?.trim() ?? '';
    }
    if (!labelText) {
      const parentLabel = htmlEl.closest('label');
      if (parentLabel) labelText = parentLabel.textContent?.trim() ?? '';
    }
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
    };
  }

  function emit(msg: unknown) {
    try {
      chrome.runtime.sendMessage(msg);
    } catch {
      // Extension context may have reloaded
    }
  }

  function checkRoute() {
    if (!recording) return;
    const nextPath = `${location.pathname}${location.search}`;
    if (nextPath !== lastPath) {
      lastPath = nextPath;
      emit({ type: 'qa:recorded-event', event: { kind: 'navigate', path: nextPath, timestamp: Date.now() } });
    }
  }

  document.addEventListener(
    'click',
    ev => {
      if (!recording && !pickingAssertion) return;
      const target = (ev.target as Element | null)?.closest('button, a, input, select, textarea, [role], [data-testid], *');
      const snap = snapshotElement(target ?? null);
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
      const el = ev.target as HTMLInputElement | HTMLTextAreaElement | null;
      if (!el || typeof el.value !== 'string') return;
      const snap = snapshotElement(el);
      if (!snap) return;
      emit({ type: 'qa:recorded-event', event: { kind: 'fill', target: snap, value: el.value, timestamp: Date.now() } });
    },
    true,
  );

  window.addEventListener('popstate', checkRoute);
  window.addEventListener('hashchange', checkRoute);

  window.addEventListener('message', ev => {
    if (ev.source !== window || !ev.data || ev.data.__ihyeonQaTap !== true) return;
    if (!watchingErrors) return;
    emit({ type: 'qa:captured-error', error: ev.data.payload });
  });

  chrome.runtime.onMessage.addListener((msg: any) => {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'qa:recorder-start') {
      recording = true;
      lastPath = `${location.pathname}${location.search}`;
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

export {};
