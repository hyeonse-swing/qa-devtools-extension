declare const chrome: any;

if (typeof chrome !== 'undefined' && chrome.devtools?.panels) {
  chrome.devtools.panels.create('@ihyeon QA', '', 'panel.html');
}

export {};
