# Jwt Decoder

Paste a JSON Web Token and see its header, payload and signature decoded instantly — 100% in your browser. A privacy-first utility for developers, QA and API debuggers.

**Live:** [jwt-decoder.itsjust.tools](https://jwt-decoder.itsjust.tools)

## Features

- **Instant live output** — header, payload and signature decode on every keystroke
- **Expiry awareness** — `exp` / `nbf` claims are checked against the current time (valid / expired / not-yet-valid)
- **Claims table** — every payload claim listed with its type and a derived UTC timestamp for `iat`, `nbf`, `exp`
- **Sample presets** — HS256, RS256, expired and `alg "none"` example tokens (fake signatures, no real credentials)
- **Copy to clipboard** — per part or the full decoded result
- **Undo/redo, clear/reset** — full state history via the shared tool shell
- **Shareable URL state** — share a URL that restores the exact token and pretty-print setting
- **Import/export** — tool state as `.itsjust.json`, plus canvas snapshots (PNG/JPEG/WebP/PDF)
- **Real keyboard shortcuts** — documented in the sidebar and the `?` overlay, all backed by real `keydown` handlers
- **Full-space responsive canvas** — no narrow fixed containers, 44×44 px touch targets
- **100% client-side** — your token never leaves the browser; there is no server, no account, no tracking

## Security note

Decoding a JWT is **not** verification. The signature can only be validated by the party that issued the token with its key, so treat all decoded contents as untrusted data.

## Keyboard shortcuts

| Key                     | Action                  |
| ----------------------- | ----------------------- |
| `C`                     | Copy decoded result     |
| `P`                     | Toggle pretty print     |
| `R`                     | Reset to sample token   |
| `?`                     | Show keyboard shortcuts |
| `Ctrl/⌘+Z` / `Ctrl/⌘+Y` | Undo / Redo (shell)     |
| `Ctrl/⌘+B`              | Toggle sidebar (shell)  |

Shortcuts are automatically disabled while you are typing in the token field.

## Development

```bash
npm install
npm run build -w @itsjust/core   # build shared core first
npm run dev
npm test
npm run test:e2e
```

## Deployment

```bash
docker build -t itsjust-jwt-decoder .
docker run -p 3000:3000 itsjust-jwt-decoder
```

Set `NEXT_PUBLIC_URL=https://jwt-decoder.itsjust.tools` in production.

## License

MIT
