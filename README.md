# ChaiCode Courses Desktop

Production-ready cross-platform desktop wrapper for [ChaiCode Courses](https://courses.chaicode.com) built with **Electron**, **TypeScript**, and **electron-builder**.

## Features

- **Native Window Chrome (Zero Overlap):** Uses standard OS frames on Windows, Linux, and macOS so `courses.chaicode.com` navigation bars are never shifted or overlapped.
- **Fast Startup & Persistent Cache:**
  - Enables QUIC, GPU rasterization, and zero-copy rendering.
  - Persistent `persist:chaicode` session with HTTP disk cache.
  - Pre-warms sockets to `courses.chaicode.com`, `accounts.google.com`, and `github.com`.
  - Shows a dark `#09090B` inline splash immediately and transitions on `dom-ready`.
- **In-App Authentication:**
  - Google, GitHub, and Email/OTP login happen natively inside the app.
  - Platform-accurate Chrome `User-Agent` and `Sec-CH-UA` headers without leaking `Electron`.
  - Disables WebAuthn/passkey prompts so OS security dialogs never interrupt sign-in.
  - Handles OAuth popups in a modal child window sharing the same persistent session.
- **Cross-Platform Polish:**
  - Native macOS menu bar (**ChaiCode**, **Edit**, **View**, **Window**), trackpad swipe navigation, Dock lifecycle.
  - System tray integration and keyboard shortcuts (`Ctrl/Cmd+R`, `F5`, `Alt+Left/Right`, `Cmd+[/]`, zoom controls, `F11`, DevTools).
  - Async window state persistence (`window-state.json`).
  - Subtle dark/light-safe scrollbar styling and lightweight SPA offline fallback.

## Project Structure

```text
├── .github/workflows/build-release.yml   # Matrix CI build for Windows & universal macOS
├── assets/icon.png                       # 1024x1024 app icon (auto-converted to .ico/.icns)
├── scripts/after-pack.js                 # macOS ad-hoc signing hook
├── src/
│   ├── main/index.ts                     # Main process, session, menus, tray, shortcuts
│   ├── preload/index.ts                  # Main-world stealth patches & contextBridge
│   └── renderer/
│       ├── inject.css                    # Non-intrusive scrollbar polish
│       └── inject.js                     # SPA navigation guard & offline banner
├── package.json
└── tsconfig.json
```

## Scripts

```bash
npm install        # Install dependencies
npm run dev        # Build TypeScript + renderer assets and launch Electron
npm run typecheck  # Run strict TypeScript typechecking
npm run build      # Compile to dist/
npm run dist:win   # Build Windows x64 NSIS installer + portable .exe
npm run dist:mac   # Build universal macOS (Apple Silicon + Intel) .dmg + .zip
```

## CI / Releases

Push a tag matching `v*` (for example `v1.0.0`) to trigger `.github/workflows/build-release.yml`, which compiles:
- **Windows:** NSIS `.exe` installer and portable `.exe` (`x64`)
- **macOS:** Universal `.dmg` and `.zip` (`arm64` + `x64`), ad-hoc signed via `scripts/after-pack.js`

Artifacts are uploaded to the workflow run and automatically attached to the GitHub Release for `v*` tags.
