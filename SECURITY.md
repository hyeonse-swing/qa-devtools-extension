# Security Policy

## Built-in Privacy & Minimal-Permission Safeguards

- **No `<all_urls>` or permanent content scripts:** `manifest.json` requests only `activeTab`, `scripting`, and `storage`. Scripts are injected strictly on demand into the inspected tab when the user clicks **Start Recording** or **Watch Errors**.
- **100% Local Processing:** Recorded steps and captured errors remain strictly in browser memory until exported locally as JSON.
- **Automatic Sensitive Field Redaction:** Inputs with `type="password"`, sensitive `autocomplete` hints (`cc-number`, `one-time-code`, `current-password`), or secret-like names are automatically replaced with `***REDACTED***`.
- **Sanitized Network Captures:** Request bodies, headers, cookies, and URL query strings are omitted from captured network errors by default.

## Reporting a Vulnerability

Please report vulnerabilities privately via [GitHub Security Advisories](https://github.com/hyeonse-swing/qa-devtools-extension/security/advisories/new).
