const extApi: any = (globalThis as any).browser ?? (globalThis as any).chrome;

const panelPorts = new Map<number, any>();
const tabTasks = new Map<number, Promise<void>>();

function enqueue(tabId: number, action: () => Promise<void>) {
  const task = (tabTasks.get(tabId) ?? Promise.resolve()).then(action).catch(() => {});
  tabTasks.set(tabId, task);
  void task.then(() => {
    if (tabTasks.get(tabId) === task) tabTasks.delete(tabId);
  });
}

async function sendToTab(tabId: number, payload: unknown): Promise<void> {
  await extApi.tabs.sendMessage(tabId, payload);
}

async function inject(tabId: number, file: string, world?: 'MAIN'): Promise<void> {
  await extApi.scripting.executeScript({
    target: { tabId },
    ...(world ? { world } : {}),
    files: [`extension/${file}.js`],
  });
}

async function pageTaps(tabId: number, mode: 'record' | 'errors' | 'all', includeDetails?: boolean) {
  await extApi.scripting.executeScript({
    target: { tabId },
    world: 'MAIN',
    args: [mode, includeDetails ?? null],
    func: (tap: 'record' | 'errors' | 'all', details: boolean | null) => {
      const hooks = window as unknown as {
        __ihyeonQaStopRouteTap?: () => void;
        __ihyeonQaErrorTap?: { configure: (value: boolean) => void; stop: () => void };
      };
      if (tap === 'record' || tap === 'all') hooks.__ihyeonQaStopRouteTap?.();
      if (tap === 'errors' || tap === 'all') {
        if (details === null) hooks.__ihyeonQaErrorTap?.stop();
        else hooks.__ihyeonQaErrorTap?.configure(details);
      }
    },
  });
}

async function stopAll(tabId: number) {
  // On navigation or tab close, the document may already be gone.
  await Promise.allSettled([sendToTab(tabId, { type: 'qa:stop-all' }), pageTaps(tabId, 'all')]);
}

extApi?.runtime?.onConnect?.addListener((port: any) => {
  if (port.name !== 'ihyeon-qa-devtools') return;
  let boundTabId: number | null = null;

  port.onMessage.addListener((msg: any) => {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'init' && boundTabId === null && Number.isInteger(msg.tabId) && msg.tabId >= 0) {
      const tabId: number = msg.tabId;
      boundTabId = tabId;
      if (panelPorts.has(tabId)) enqueue(tabId, () => stopAll(tabId));
      panelPorts.set(tabId, port);
      return;
    }
    const tabId = boundTabId;
    if (tabId === null || panelPorts.get(tabId) !== port) return;

    if (msg.type === 'capture-heartbeat') return;
    const includeDetails = msg.includeDetails === true;
    enqueue(tabId, async () => {
      if (panelPorts.get(tabId) !== port) return;
      try {
        if (msg.type === 'start-recording') {
          await inject(tabId, 'content-recorder');
          await inject(tabId, 'page-route-tap', 'MAIN');
          await sendToTab(tabId, { type: 'qa:recorder-start', includeDetails });
        } else if (msg.type === 'stop-recording') {
          await sendToTab(tabId, { type: 'qa:recorder-stop' }).catch(() => {});
          await pageTaps(tabId, 'record');
        } else if (msg.type === 'toggle-assertion-picker') {
          const enabled = msg.enabled === true;
          if (enabled) await inject(tabId, 'content-recorder');
          await sendToTab(tabId, { type: 'qa:toggle-picker', enabled, includeDetails });
        } else if (msg.type === 'start-error-watch') {
          await inject(tabId, 'content-recorder');
          await sendToTab(tabId, { type: 'qa:errors-start', includeDetails });
          await inject(tabId, 'page-error-tap', 'MAIN');
          if (includeDetails) await pageTaps(tabId, 'errors', true);
        } else if (msg.type === 'stop-error-watch') {
          await sendToTab(tabId, { type: 'qa:errors-stop' }).catch(() => {});
          await pageTaps(tabId, 'errors');
        }
      } catch {
        await stopAll(tabId);
        if (panelPorts.get(tabId) === port) port.postMessage({ type: 'qa:capture-unavailable' });
      }
    });
  });

  function onDisconnect() {
    const tabId = boundTabId;
    if (tabId === null || panelPorts.get(tabId) !== port) return;
    panelPorts.delete(tabId);
    enqueue(tabId, () => stopAll(tabId));
  }

  port.onDisconnect.addListener(onDisconnect);
});

extApi?.runtime?.onMessage?.addListener((msg: any, sender: any) => {
  const tabId = sender?.tab?.id;
  const port = panelPorts.get(tabId);
  if (!port || sender.frameId !== 0 || sender.id !== extApi.runtime.id) return;
  try {
    port.postMessage(msg);
  } catch {
    panelPorts.delete(tabId);
    enqueue(tabId, () => stopAll(tabId));
  }
});

export {};
