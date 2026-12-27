# Security Policy

- **Minimal permissions.** The extension uses `activeTab` and `scripting` only. The user clicks the extension toolbar action to grant temporary access to the active tab, then starts recording or error watching from DevTools. Stop and disconnect detach the listeners and restore hooks still owned by the extension.
- **Local processing.** Steps and errors stay in bounded memory until the user copies or downloads JSON. The extension has no upload service or persistent storage permission.
- **Minimal capture by default.** Route queries and fragments, field and selection values, page text, raw error messages, and stacks are excluded. Structural locators, route paths, error types, origins, and status codes can still be useful in review. Check paths and origins before sharing.
- **Explicit detailed capture.** Enable detail mode only for approved test data. Passwords and recognized sensitive fields remain masked. Network capture omits request bodies, headers, and cookies. Turning off detail mode clears existing captures. Before a detailed copy or download, the panel shows the exact JSON and requires confirmation. Cancelling does not export the snapshot.

Please report security issues privately via [GitHub Security Advisories](https://github.com/hyeonse-swing/qa-devtools-extension/security/advisories/new).
