# @ihyeon QA DevTools Extension (MV3)

Local-first Chrome / Arc / Edge Manifest V3 DevTools extension providing a **click-and-export GUI entry point** for the `@ihyeon` QA ecosystem:

- **Record Flow tab:** Record clicks, inputs, open Shadow DOM interactions (`event.composedPath()`), dynamic SPA route navigations (`pushState` / `replaceState` / `popstate` / `hashchange`), and explicit element assertions (`assertVisible` / `assertText`) and export schema-valid `flow-qa/suite-1` JSON directly for `@ihyeon/flow-qa`.
- **Errors tab:** Capture unhandled exceptions, promise rejections, `console.error`, and `fetch` 4xx/5xx failures on demand and export `browser-error-log/v1` JSON + `{ project, eventId }` references directly for `@ihyeon/error-to-test` and `qa.hyeonse.dev`.
- **100% local & minimal permissions:** Only `activeTab`, `scripting`, and `storage` — zero `<all_urls>` background injection, zero cloud upload, automatic redaction of password/card inputs, bilingual EN/KO UI, and dark/light HDS-tokenized styling (`axe-core` WCAG 2.0 A/AA 0 violations).

> 한국어 문서는 [README.ko.md](https://github.com/hyeonse-swing/qa-devtools-extension/blob/main/README.ko.md)를 참고하세요.

## Install Locally (Load Unpacked)

```bash
npm ci
npm run build
```

1. Open `chrome://extensions` (or `arc://extensions` / `edge://extensions`).
2. Enable **Developer mode**.
3. Click **Load unpacked** and select `dist/extension/`.
4. Open DevTools (`F12` / `Cmd+Opt+I`) and switch to the **`@ihyeon QA`** panel.

To build a distributable `.zip` archive:

```bash
npm run pack:zip
```

## Interoperability

- Exported `*.suite.json` → validate & run directly with `npx @ihyeon/flow-qa validate` / `run` (or `qa_run_flow` via `@ihyeon/qa-mcp`).
- Exported `errors.json` → analyze directly with `npx @ihyeon/error-to-test analyze --input errors.json` (or validate in `https://qa.hyeonse.dev/#validator`).

## Distribution & Chrome Web Store

- GitHub Releases automatically publish `qa-devtools-extension-v<version>.zip` and `SHA256SUMS` when a new version lands on `main`.
- Chrome Web Store submission copy, permission justifications, privacy declarations, and asset checklist: [docs/chrome-web-store.md](docs/chrome-web-store.md).

## License

MIT © Hyeonse Im
