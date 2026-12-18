const extApi: any = (globalThis as any).browser ?? (globalThis as any).chrome;

if (extApi?.devtools?.panels?.create) {
  extApi.devtools.panels.create('@ihyeon QA', 'icons/icon-16.png', 'panel.html');
}

export {};
