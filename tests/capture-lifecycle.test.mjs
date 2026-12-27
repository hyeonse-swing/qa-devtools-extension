import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import test from 'node:test';

function eventHook() {
  const listeners = new Set();
  return {
    addListener(listener) { listeners.add(listener); },
    emit(...args) {
      for (const listener of listeners) listener(...args);
    },
  };
}

test('closing the DevTools panel stops both captures and releases the inspected page hooks', async () => {
  const calls = [];
  let denyScripts = false;
  const onConnect = eventHook();
  const onMessage = eventHook();
  globalThis.browser = {
    runtime: { id: 'fixture', onConnect, onMessage },
    tabs: {
      async sendMessage(tabId, payload) {
        calls.push(['content', tabId, payload]);
      },
    },
    scripting: {
      async executeScript(options) {
        if (denyScripts) throw new Error('Tab permission is unavailable');
        calls.push(['script', options.target.tabId, options.files ?? options.args]);
      },
    },
  };
  try {
    await import('../dist/extension/extension/background.js');
    const port = {
      name: 'ihyeon-qa-devtools',
      onMessage: eventHook(),
      onDisconnect: eventHook(),
      postMessage(payload) { calls.push(['panel', payload]); },
    };
    onConnect.emit(port);
    port.onMessage.emit({ type: 'init', tabId: 42 });
    port.onMessage.emit({ type: 'start-recording' });
    port.onMessage.emit({ type: 'start-error-watch', includeDetails: true });
    await setImmediate();
    assert.ok(calls.some(([, , option]) => option?.type === 'qa:recorder-start'));
    assert.ok(calls.some(([, , option]) => option?.type === 'qa:errors-start' && option.includeDetails));
    assert.ok(calls.some(([, , option]) => option?.[0] === 'errors' && option[1] === true));

    port.onDisconnect.emit();
    await setImmediate();
    assert.ok(calls.some(([, , option]) => option?.type === 'qa:stop-all'));
    assert.ok(calls.some(([, , option]) => option?.[0] === 'all' && option[1] === null));

    denyScripts = true;
    const deniedPort = { ...port, onMessage: eventHook(), onDisconnect: eventHook() };
    onConnect.emit(deniedPort);
    deniedPort.onMessage.emit({ type: 'init', tabId: 43 });
    deniedPort.onMessage.emit({ type: 'start-recording' });
    await setImmediate();
    assert.ok(calls.some(([kind, option]) => kind === 'panel' && option.type === 'qa:capture-unavailable'));
  } finally {
    delete globalThis.browser;
  }
});
