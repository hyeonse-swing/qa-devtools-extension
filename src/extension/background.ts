declare const chrome: any;

const panelPorts = new Map<number, any>();

chrome.runtime.onConnect.addListener((port: any) => {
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
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ['extension/content-recorder.js'],
      });
      await chrome.scripting.executeScript({
        target: { tabId },
        world: 'MAIN',
        files: ['extension/page-route-tap.js'],
      });
      chrome.tabs.sendMessage(tabId, { type: 'qa:recorder-start' }).catch(() => {});
    } else if (msg.type === 'stop-recording') {
      chrome.tabs.sendMessage(tabId, { type: 'qa:recorder-stop' }).catch(() => {});
    } else if (msg.type === 'toggle-assertion-picker') {
      chrome.tabs.sendMessage(tabId, { type: 'qa:toggle-picker', enabled: Boolean(msg.enabled) }).catch(() => {});
    } else if (msg.type === 'start-error-watch') {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ['extension/content-recorder.js'],
      });
      await chrome.scripting.executeScript({
        target: { tabId },
        world: 'MAIN',
        files: ['extension/page-error-tap.js'],
      });
      chrome.tabs.sendMessage(tabId, { type: 'qa:errors-start' }).catch(() => {});
    } else if (msg.type === 'stop-error-watch') {
      chrome.tabs.sendMessage(tabId, { type: 'qa:errors-stop' }).catch(() => {});
    }
  });

  port.onDisconnect.addListener(() => {
    if (boundTabId !== null && panelPorts.get(boundTabId) === port) {
      panelPorts.delete(boundTabId);
    }
  });
});

chrome.runtime.onMessage.addListener((msg: any, sender: any) => {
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
