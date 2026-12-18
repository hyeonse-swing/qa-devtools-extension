const extApi: any = (globalThis as any).browser ?? (globalThis as any).chrome;

const panelPorts = new Map<number, any>();

function sendToTab(tabId: number, payload: unknown): void {
  try {
    Promise.resolve(extApi?.tabs?.sendMessage?.(tabId, payload)).catch(() => {});
  } catch {
    // Tab may have navigated or closed
  }
}

async function injectScript(tabId: number, files: string[], world?: 'MAIN'): Promise<void> {
  if (!extApi?.scripting?.executeScript) return;
  try {
    await extApi.scripting.executeScript({
      target: { tabId },
      ...(world ? { world } : {}),
      files,
    });
  } catch {
    // Restricted pages (chrome://, about:, addons.mozilla.org) cannot be scripted
  }
}

extApi?.runtime?.onConnect?.addListener((port: any) => {
  if (port.name !== 'ihyeon-qa-devtools') return;
  let boundTabId: number | null = null;

  port.onMessage.addListener(async (msg: any) => {
    if (!msg || typeof msg !== 'object') return;
    const tabId = typeof msg.tabId === 'number' ? msg.tabId : boundTabId;
    if (msg.type === 'init' && typeof msg.tabId === 'number') {
      boundTabId = msg.tabId;
      panelPorts.set(msg.tabId, port);
      return;
    }
    if (typeof tabId !== 'number') return;

    if (msg.type === 'start-recording') {
      await injectScript(tabId, ['extension/content-recorder.js']);
      await injectScript(tabId, ['extension/page-route-tap.js'], 'MAIN');
      sendToTab(tabId, { type: 'qa:recorder-start' });
    } else if (msg.type === 'stop-recording') {
      sendToTab(tabId, { type: 'qa:recorder-stop' });
    } else if (msg.type === 'toggle-assertion-picker') {
      sendToTab(tabId, { type: 'qa:toggle-picker', enabled: Boolean(msg.enabled) });
    } else if (msg.type === 'start-error-watch') {
      await injectScript(tabId, ['extension/content-recorder.js']);
      await injectScript(tabId, ['extension/page-error-tap.js'], 'MAIN');
      sendToTab(tabId, { type: 'qa:errors-start' });
    } else if (msg.type === 'stop-error-watch') {
      sendToTab(tabId, { type: 'qa:errors-stop' });
    }
  });

  port.onDisconnect.addListener(() => {
    if (boundTabId !== null && panelPorts.get(boundTabId) === port) {
      panelPorts.delete(boundTabId);
    }
  });
});

extApi?.runtime?.onMessage?.addListener((msg: any, sender: any) => {
  const tabId = sender?.tab?.id;
  if (typeof tabId !== 'number') return;
  const port = panelPorts.get(tabId);
  if (port) {
    try {
      port.postMessage(msg);
    } catch {
      panelPorts.delete(tabId);
    }
  }
});

export {};
