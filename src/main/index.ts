import * as ElectronModule from 'electron';
import {
  app,
  BrowserWindow,
  Menu,
  MenuItemConstructorOptions,
  session,
  shell,
  Tray,
  nativeImage,
  WebContentsView,
} from 'electron';

interface ElectronComponentsAPI {
  whenReady: () => Promise<void>;
  status?: () => unknown;
}

const components = (ElectronModule as unknown as { components?: ElectronComponentsAPI }).components;
import * as fs from 'fs';
import * as path from 'path';

// Hardware/network acceleration and OAuth compatibility / passkey opt-out flags
app.commandLine.appendSwitch('enable-quic');
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('enable-zero-copy');
app.commandLine.appendSwitch('disable-blink-features', 'AutomationControlled');
app.commandLine.appendSwitch('disable-features', 'WebAuthentication,WebAuthnRemoteDesktopSupport');

const APP_TITLE = 'ChaiCode';
const TARGET_URL = 'https://courses.chaicode.com/learn';
const TARGET_HOST = 'courses.chaicode.com';
const SESSION_PARTITION = 'persist:chaicode';
const IS_MAC = process.platform === 'darwin';
const DEFAULT_BOUNDS = { width: 1366, height: 850 };
const MIN_WIDTH = 1024;
const MIN_HEIGHT = 700;

interface WindowState {
  width: number;
  height: number;
  x?: number;
  y?: number;
  isMaximized?: boolean;
}

let mainWindow: BrowserWindow | null = null;
let splashView: WebContentsView | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let saveStateTimer: NodeJS.Timeout | null = null;

function getIconPath(): string {
  return path.join(app.getAppPath(), 'assets', 'icon.png');
}

function getPreloadPath(): string {
  return path.join(__dirname, '..', 'preload', 'index.js');
}

function getRendererAssetPath(filename: string): string {
  return path.join(__dirname, '..', 'renderer', filename);
}

function getWindowStatePath(): string {
  return path.join(app.getPath('userData'), 'window-state.json');
}

const ALLOWED_INTERNAL_HOSTS = ['courses.chaicode.com', 'chaicode.com'];
const AUTH_POPUP_HOSTS = [
  'courses.chaicode.com',
  'chaicode.com',
  'accounts.google.com',
  'apis.google.com',
  'oauth2.googleapis.com',
  'api.github.com',
  'appleid.apple.com',
  'login.microsoftonline.com',
  'auth0.com',
  'clerk.com',
  'clerk.accounts.dev',
  'firebaseapp.com',
  'supabase.co',
  'api.razorpay.com',
  'checkout.razorpay.com',
  'js.stripe.com',
  'checkout.stripe.com',
  'hooks.stripe.com',
  'challenges.cloudflare.com',
];

const AUTH_POPUP_HOST_PATHS: Array<{ host: string; pathPrefix: string }> = [
  { host: 'github.com', pathPrefix: '/login' },
  { host: 'github.com', pathPrefix: '/sessions' },
  { host: 'github.com', pathPrefix: '/oauth' },
];

let headersHookAttached = false;

function getChromeMajorVersion(): string {
  const version = process.versions.chrome || '134.0.0.0';
  return version.split('.')[0] || '134';
}

function buildChromeUserAgent(): string {
  const major = getChromeMajorVersion();
  if (IS_MAC) {
    return `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36`;
  }
  if (process.platform === 'linux') {
    return `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36`;
  }
  return `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36`;
}

function buildSecChUaHeader(): string {
  const major = getChromeMajorVersion();
  return `"Chromium";v="${major}", "Google Chrome";v="${major}", "Not:A-Brand";v="99"`;
}

function getSecChUaPlatform(): string {
  if (IS_MAC) return '"macOS"';
  if (process.platform === 'linux') return '"Linux"';
  return '"Windows"';
}

function matchesHost(hostname: string, domain: string): boolean {
  const host = hostname.toLowerCase();
  const target = domain.toLowerCase();
  return host === target || host.endsWith(`.${target}`);
}

function buildSplashDataUrl(): string {
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 100%;
      height: 100%;
      background: #09090B;
      color: #F4F4F5;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      user-select: none;
    }
    .splash {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 20px;
    }
    .mark {
      width: 56px;
      height: 56px;
      border-radius: 14px;
      background: linear-gradient(135deg, #F97316, #F59E0B);
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 12px 32px rgba(249, 115, 22, 0.28);
    }
    .mark svg { width: 30px; height: 30px; fill: #09090B; }
    .title {
      font-size: 20px;
      font-weight: 600;
      letter-spacing: -0.02em;
      color: #FAFAFA;
    }
    .track {
      width: 140px;
      height: 3px;
      background: #27272A;
      border-radius: 999px;
      overflow: hidden;
    }
    .bar {
      width: 45%;
      height: 100%;
      background: linear-gradient(90deg, #F97316, #FBBF24);
      border-radius: 999px;
      animation: slide 1.1s ease-in-out infinite;
    }
    @keyframes slide {
      0% { transform: translateX(-110%); }
      100% { transform: translateX(310%); }
    }
  </style>
</head>
<body>
  <div class="splash">
    <div class="mark" aria-hidden="true">
      <svg viewBox="0 0 24 24"><path d="M4 9h12v5a6 6 0 0 1-12 0V9Zm12 1h2a2.5 2.5 0 0 1 0 5h-2v-1.8h2a.7.7 0 0 0 0-1.4h-2V10ZM6 5.5c0-1 1-1.5 1-2.5h1.6c0 1.2-1 1.7-1 2.7H6Zm4 0c0-1 1-1.5 1-2.5h1.6c0 1.2-1 1.7-1 2.7H10Z"/></svg>
    </div>
    <div class="title">ChaiCode</div>
    <div class="track"><div class="bar"></div></div>
  </div>
</body>
</html>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

function buildOfflineDataUrl(failedUrl: string, errorDescription: string): string {
  const safeUrl = failedUrl.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const safeErr = errorDescription.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>ChaiCode — Offline</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 100%;
      height: 100%;
      background: #09090B;
      color: #F4F4F5;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
    }
    .card {
      max-width: 440px;
      width: 100%;
      text-align: center;
      background: #18181B;
      border: 1px solid #27272A;
      border-radius: 16px;
      padding: 36px 28px;
    }
    h1 { font-size: 20px; font-weight: 600; margin-bottom: 10px; color: #FAFAFA; }
    p { font-size: 14px; color: #A1A1AA; line-height: 1.5; margin-bottom: 8px; word-break: break-word; }
    .code { font-size: 12px; color: #71717A; margin-bottom: 24px; }
    button {
      background: #F97316;
      color: #09090B;
      border: none;
      border-radius: 10px;
      padding: 10px 22px;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
    }
    button:hover { background: #FB923C; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Unable to reach ChaiCode</h1>
    <p>Check your internet connection and try again.</p>
    <div class="code">${safeUrl}${safeErr ? ` — ${safeErr}` : ''}</div>
    <button onclick="window.location.href='${TARGET_URL}'">Retry</button>
  </div>
</body>
</html>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

function isInternalHost(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return ALLOWED_INTERNAL_HOSTS.some((d) => matchesHost(parsed.hostname, d));
  } catch {
    return false;
  }
}

function isInAppAuthUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;

    if (AUTH_POPUP_HOSTS.some((d) => matchesHost(parsed.hostname, d))) {
      return true;
    }

    for (const rule of AUTH_POPUP_HOST_PATHS) {
      if (
        matchesHost(parsed.hostname, rule.host) &&
        parsed.pathname.toLowerCase().startsWith(rule.pathPrefix)
      ) {
        return true;
      }
    }

    const lower = parsed.pathname.toLowerCase();
    const query = parsed.search.toLowerCase();
    if (
      lower.includes('/oauth') ||
      lower.includes('/authorize') ||
      query.includes('client_id=') ||
      query.includes('redirect_uri=')
    ) {
      return true;
    }

    return false;
  } catch {
    return false;
  }
}

function isMarketingHomeUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.hostname.toLowerCase() !== TARGET_HOST) {
      return false;
    }
    const normalizedPath = parsed.pathname.replace(/\/+$/, '') || '/';
    return normalizedPath === '/';
  } catch {
    return false;
  }
}

function isSafeExternalUrl(rawUrl: string): boolean {
  try {
    const protocol = new URL(rawUrl).protocol;
    return protocol === 'https:' || protocol === 'http:';
  } catch {
    return false;
  }
}

async function readWindowState(): Promise<WindowState> {
  try {
    const raw = await fs.promises.readFile(getWindowStatePath(), 'utf-8');
    const parsed = JSON.parse(raw) as Partial<WindowState>;
    const width =
      typeof parsed.width === 'number' && parsed.width >= MIN_WIDTH
        ? parsed.width
        : DEFAULT_BOUNDS.width;
    const height =
      typeof parsed.height === 'number' && parsed.height >= MIN_HEIGHT
        ? parsed.height
        : DEFAULT_BOUNDS.height;

    const state: WindowState = {
      width,
      height,
      isMaximized: Boolean(parsed.isMaximized),
    };

    if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
      state.x = parsed.x;
      state.y = parsed.y;
    }

    return state;
  } catch {
    return { ...DEFAULT_BOUNDS };
  }
}

async function writeWindowState(win: BrowserWindow): Promise<void> {
  if (win.isDestroyed()) return;
  try {
    const isMaximized = win.isMaximized();
    const bounds = isMaximized ? win.getNormalBounds() : win.getBounds();
    const payload: WindowState = {
      width: Math.max(bounds.width, MIN_WIDTH),
      height: Math.max(bounds.height, MIN_HEIGHT),
      x: bounds.x,
      y: bounds.y,
      isMaximized,
    };
    const filePath = getWindowStatePath();
    await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
    await fs.promises.writeFile(filePath, JSON.stringify(payload, null, 2), 'utf-8');
  } catch {
    // Non-critical persistence error ignored
  }
}

function scheduleSaveWindowState(win: BrowserWindow): void {
  if (saveStateTimer) {
    clearTimeout(saveStateTimer);
  }
  saveStateTimer = setTimeout(() => {
    saveStateTimer = null;
    void writeWindowState(win);
  }, 400);
}

function destroySplashOverlay(): void {
  if (!splashView) return;
  if (mainWindow && !mainWindow.isDestroyed()) {
    try {
      mainWindow.contentView.removeChildView(splashView);
    } catch {
      // Already detached
    }
  }
  try {
    splashView.webContents.close();
  } catch {
    // Already closed
  }
  splashView = null;
}

function syncSplashBounds(win: BrowserWindow): void {
  if (!splashView || win.isDestroyed()) return;
  const [width, height] = win.getContentSize();
  splashView.setBounds({ x: 0, y: 0, width, height });
}

function attachSplashOverlay(win: BrowserWindow): void {
  const view = new WebContentsView({
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });
  splashView = view;
  win.contentView.addChildView(view);
  syncSplashBounds(win);
  void view.webContents.loadURL(buildSplashDataUrl());
}

async function injectRendererAssets(win: BrowserWindow): Promise<void> {
  if (win.isDestroyed()) return;
  const wc = win.webContents;
  try {
    const css = await fs.promises.readFile(getRendererAssetPath('inject.css'), 'utf-8');
    await wc.insertCSS(css);
  } catch {
    // Optional styling
  }
  try {
    const js = await fs.promises.readFile(getRendererAssetPath('inject.js'), 'utf-8');
    await wc.executeJavaScript(js, true);
  } catch {
    // Optional renderer helper
  }
}

function configureWindowOpenHandler(
  parentWin: BrowserWindow,
  wc: Electron.WebContents,
  userAgent: string
): void {
  wc.setWindowOpenHandler((details) => {
    const targetUrl = details.url;

    // Allow Google, GitHub, Apple, courses.chaicode.com, and OAuth/checkout popups
    // using action:'allow' so window.opener is preserved cleanly for popup callbacks.
    if (isInAppAuthUrl(targetUrl)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          parent: parentWin,
          modal: true,
          width: 500,
          height: 680,
          minWidth: 420,
          minHeight: 520,
          backgroundColor: '#09090B',
          autoHideMenuBar: true,
          title: 'Sign in — ChaiCode',
          webPreferences: {
            preload: getPreloadPath(),
            partition: SESSION_PARTITION,
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
          },
        },
      };
    }

    // Unrelated external links open in the user's default system browser
    if (isSafeExternalUrl(targetUrl)) {
      void shell.openExternal(targetUrl);
    }
    return { action: 'deny' };
  });

  wc.on('did-create-window', (childWin) => {
    childWin.webContents.setUserAgent(userAgent);
    childWin.setMenuBarVisibility(false);

    // Automatically close auth modal and load /learn when OAuth redirects back to courses.chaicode.com
    childWin.webContents.on('did-navigate', (_event, navUrl) => {
      try {
        const parsed = new URL(navUrl);
        if (!isInternalHost(navUrl)) return;
        const p = parsed.pathname.toLowerCase();
        if (!p.startsWith('/api/auth/') && !p.startsWith('/login') && !p.startsWith('/signin')) {
          if (!parentWin.isDestroyed()) {
            const destination = isMarketingHomeUrl(navUrl) ? TARGET_URL : navUrl;
            void parentWin.loadURL(destination);
          }
          if (!childWin.isDestroyed()) {
            childWin.close();
          }
        }
      } catch {
        // Ignore invalid URLs
      }
    });

    // Ensure nested popups follow the same policy
    configureWindowOpenHandler(parentWin, childWin.webContents, userAgent);
  });
}

function configureSession(): string {
  const ses = session.fromPartition(SESSION_PARTITION, { cache: true });
  const chromeUa = buildChromeUserAgent();

  ses.setUserAgent(chromeUa);

  // Overwrite Client Hints & User-Agent headers so Electron never appears in HTTP headers
  if (!headersHookAttached) {
    headersHookAttached = true;
    const secChUa = buildSecChUaHeader();
    const secChUaPlatform = getSecChUaPlatform();

    ses.webRequest.onBeforeSendHeaders((details, callback) => {
      const headers = { ...details.requestHeaders };
      headers['User-Agent'] = chromeUa;
      headers['Sec-CH-UA'] = secChUa;
      headers['Sec-CH-UA-Platform'] = secChUaPlatform;
      headers['Sec-CH-UA-Mobile'] = '?0';
      delete headers['X-Requested-With'];
      delete headers['x-requested-with'];
      callback({ requestHeaders: headers });
    });
  }

  // Deny WebAuthn / Passkey prompts so Google falls back to standard password / 2FA sign-in
  // Explicitly allow Widevine DRM ('mediaKeySystem') for protected course video playback
  ses.setPermissionRequestHandler((_webContents, permission, callback) => {
    const perm = permission as string;
    if (perm === 'publickey-credentials-get' || perm === 'publickey-credentials-create') {
      callback(false);
      return;
    }
    if (perm === 'mediaKeySystem') {
      callback(true);
      return;
    }
    callback(true);
  });

  // Pre-warm sockets for target origin and OAuth providers
  ses.preconnect({ url: 'https://courses.chaicode.com/learn', numSockets: 4 });
  ses.preconnect({ url: 'https://accounts.google.com', numSockets: 2 });
  ses.preconnect({ url: 'https://github.com', numSockets: 2 });

  return chromeUa;
}

function navigateBack(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.webContents.canGoBack()) {
    mainWindow.webContents.goBack();
  }
}

function navigateForward(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.webContents.canGoForward()) {
    mainWindow.webContents.goForward();
  }
}

function adjustZoom(delta: number): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const current = mainWindow.webContents.getZoomLevel();
  mainWindow.webContents.setZoomLevel(Math.max(-3, Math.min(3, current + delta)));
}

function setupMacMenu(): void {
  if (!IS_MAC) return;

  const template: MenuItemConstructorOptions[] = [
    {
      label: APP_TITLE,
      submenu: [
        { role: 'about', label: `About ${APP_TITLE}` },
        { type: 'separator' },
        { role: 'hide', label: `Hide ${APP_TITLE}`, accelerator: 'Cmd+H' },
        { role: 'hideOthers', label: 'Hide Others', accelerator: 'Alt+Cmd+H' },
        { role: 'unhide', label: 'Show All' },
        { type: 'separator' },
        { role: 'quit', label: `Quit ${APP_TITLE}`, accelerator: 'Cmd+Q' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo', accelerator: 'Cmd+Z' },
        { role: 'redo', accelerator: 'Shift+Cmd+Z' },
        { type: 'separator' },
        { role: 'cut', accelerator: 'Cmd+X' },
        { role: 'copy', accelerator: 'Cmd+C' },
        { role: 'paste', accelerator: 'Cmd+V' },
        { role: 'selectAll', accelerator: 'Cmd+A' },
      ],
    },
    {
      label: 'View',
      submenu: [
        {
          label: 'Back',
          accelerator: 'Cmd+[',
          click: () => navigateBack(),
        },
        {
          label: 'Forward',
          accelerator: 'Cmd+]',
          click: () => navigateForward(),
        },
        {
          label: 'Reload',
          accelerator: 'Cmd+R',
          click: () => mainWindow?.webContents.reload(),
        },
        {
          label: 'Force Reload',
          accelerator: 'Shift+Cmd+R',
          click: () => mainWindow?.webContents.reloadIgnoringCache(),
        },
        { type: 'separator' },
        {
          label: 'Actual Size',
          accelerator: 'Cmd+0',
          click: () => mainWindow?.webContents.setZoomLevel(0),
        },
        {
          label: 'Zoom In',
          accelerator: 'Cmd+=',
          click: () => adjustZoom(0.5),
        },
        {
          label: 'Zoom Out',
          accelerator: 'Cmd+-',
          click: () => adjustZoom(-0.5),
        },
        { type: 'separator' },
        {
          role: 'togglefullscreen',
          label: 'Toggle Full Screen',
          accelerator: 'Ctrl+Cmd+F',
        },
      ],
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize', accelerator: 'Cmd+M' },
        { role: 'zoom' },
        { role: 'close', accelerator: 'Cmd+W' },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function setupTray(): void {
  if (tray) return;
  try {
    const iconPath = getIconPath();
    const img = fs.existsSync(iconPath)
      ? nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 })
      : nativeImage.createEmpty();

    tray = new Tray(img);
    tray.setToolTip(APP_TITLE);

    const contextMenu = Menu.buildFromTemplate([
      {
        label: 'Show ChaiCode',
        click: () => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.show();
            mainWindow.focus();
          } else {
            createMainWindow(configureSession());
          }
        },
      },
      {
        label: 'Reload',
        click: () => mainWindow?.webContents.reload(),
      },
      {
        label: 'Open in Browser',
        click: () => void shell.openExternal(TARGET_URL),
      },
      { type: 'separator' },
      {
        label: 'Quit',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]);

    tray.setContextMenu(contextMenu);
    tray.on('click', () => {
      if (!mainWindow || mainWindow.isDestroyed()) {
        createMainWindow(configureSession());
        return;
      }
      if (mainWindow.isVisible()) {
        mainWindow.focus();
      } else {
        mainWindow.show();
      }
    });
  } catch {
    // Tray initialization is non-critical
  }
}

function bindKeyboardShortcuts(win: BrowserWindow): void {
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;

    const mod = IS_MAC ? input.meta : input.control;
    const key = input.key.toLowerCase();

    if (mod && key === 'r') {
      event.preventDefault();
      if (input.shift) {
        win.webContents.reloadIgnoringCache();
      } else {
        win.webContents.reload();
      }
      return;
    }

    if (key === 'f5') {
      event.preventDefault();
      win.webContents.reload();
      return;
    }

    if (key === 'f11' && !IS_MAC) {
      event.preventDefault();
      win.setFullScreen(!win.isFullScreen());
      return;
    }

    if ((IS_MAC && input.meta && key === '[') || (!IS_MAC && input.alt && key === 'arrowleft')) {
      event.preventDefault();
      navigateBack();
      return;
    }

    if ((IS_MAC && input.meta && key === ']') || (!IS_MAC && input.alt && key === 'arrowright')) {
      event.preventDefault();
      navigateForward();
      return;
    }

    if (mod && (key === '=' || key === '+')) {
      event.preventDefault();
      adjustZoom(0.5);
      return;
    }

    if (mod && key === '-') {
      event.preventDefault();
      adjustZoom(-0.5);
      return;
    }

    if (mod && key === '0') {
      event.preventDefault();
      win.webContents.setZoomLevel(0);
      return;
    }

    if (
      (IS_MAC && input.meta && input.alt && key === 'i') ||
      (!IS_MAC && input.control && input.shift && key === 'i')
    ) {
      event.preventDefault();
      win.webContents.toggleDevTools();
    }
  });
}

function createMainWindow(userAgent: string): BrowserWindow {
  const iconPath = getIconPath();
  const hasIcon = fs.existsSync(iconPath);

  const windowOptions: Electron.BrowserWindowConstructorOptions = IS_MAC
    ? {
        width: DEFAULT_BOUNDS.width,
        height: DEFAULT_BOUNDS.height,
        minWidth: MIN_WIDTH,
        minHeight: MIN_HEIGHT,
        title: APP_TITLE,
        backgroundColor: '#09090B',
        frame: true,
        titleBarStyle: 'hiddenInset',
        trafficLightPosition: { x: 14, y: 12 },
        show: true,
        ...(hasIcon ? { icon: iconPath } : {}),
        webPreferences: {
          partition: SESSION_PARTITION,
          preload: getPreloadPath(),
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
          spellcheck: true,
          backgroundThrottling: false,
        },
      }
    : {
        width: DEFAULT_BOUNDS.width,
        height: DEFAULT_BOUNDS.height,
        minWidth: MIN_WIDTH,
        minHeight: MIN_HEIGHT,
        title: APP_TITLE,
        backgroundColor: '#09090B',
        frame: true,
        titleBarStyle: 'hidden',
        titleBarOverlay: {
          color: '#0B0F19',
          symbolColor: '#E4E4E7',
          height: 32,
        },
        autoHideMenuBar: true,
        show: true,
        ...(hasIcon ? { icon: iconPath } : {}),
        webPreferences: {
          partition: SESSION_PARTITION,
          preload: getPreloadPath(),
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
          spellcheck: true,
          backgroundThrottling: false,
        },
      };

  const win = new BrowserWindow(windowOptions);
  mainWindow = win;

  if (!IS_MAC) {
    win.setMenuBarVisibility(false);
  }

  win.webContents.setUserAgent(userAgent);

  // Attach dark inline splash view while the real site loads on the very first tick
  attachSplashOverlay(win);
  void win.loadURL(TARGET_URL);

  win.on('resize', () => {
    syncSplashBounds(win);
    scheduleSaveWindowState(win);
  });

  win.on('move', () => scheduleSaveWindowState(win));
  win.on('maximize', () => scheduleSaveWindowState(win));
  win.on('unmaximize', () => scheduleSaveWindowState(win));

  // macOS two-finger trackpad swipe navigation
  if (IS_MAC) {
    win.on('swipe', (_event, direction) => {
      if (direction === 'left') {
        navigateBack();
      } else if (direction === 'right') {
        navigateForward();
      }
    });
  }

  // Transition off splash as soon as dom-ready fires (do not wait for did-finish-load)
  win.webContents.on('dom-ready', () => {
    destroySplashOverlay();
    void injectRendererAssets(win);
  });

  // Fallback offline page on network failures (ignore -3 ERR_ABORTED)
  win.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return;
    destroySplashOverlay();
    if (!win.isDestroyed()) {
      void win.loadURL(buildOfflineDataUrl(validatedURL || TARGET_URL, errorDescription));
    }
  });

  // Allow internal courses.chaicode.com and OAuth provider navigations, blocking marketing root "/"
  win.webContents.on('will-navigate', (event, nextUrl) => {
    if (isMarketingHomeUrl(nextUrl)) {
      event.preventDefault();
      void win.loadURL(TARGET_URL);
      return;
    }
    if (isInternalHost(nextUrl) || isInAppAuthUrl(nextUrl)) {
      return;
    }
    event.preventDefault();
    if (isSafeExternalUrl(nextUrl)) {
      void shell.openExternal(nextUrl);
    }
  });

  win.webContents.on('did-navigate', (_event, nextUrl) => {
    if (isMarketingHomeUrl(nextUrl) && !win.isDestroyed()) {
      void win.loadURL(TARGET_URL);
    }
  });

  win.webContents.on('did-navigate-in-page', (_event, nextUrl) => {
    if (isMarketingHomeUrl(nextUrl) && !win.isDestroyed()) {
      void win.loadURL(TARGET_URL);
    }
  });

  // External link and OAuth popup handling (preserves window.opener via action:'allow')
  configureWindowOpenHandler(win, win.webContents, userAgent);

  bindKeyboardShortcuts(win);

  win.on('close', () => {
    if (!isQuitting) {
      void writeWindowState(win);
    }
  });

  win.on('closed', () => {
    destroySplashOverlay();
    if (mainWindow === win) {
      mainWindow = null;
    }
  });

  // Defer non-critical startup work so loadURL executes on the very first tick
  setImmediate(() => {
    setupMacMenu();
    setupTray();
    void readWindowState().then((state) => {
      if (win.isDestroyed()) return;
      const bounds: Electron.Rectangle = {
        width: state.width,
        height: state.height,
        x: state.x ?? win.getBounds().x,
        y: state.y ?? win.getBounds().y,
      };
      win.setBounds(bounds);
      if (state.isMaximized) {
        win.maximize();
      }
      syncSplashBounds(win);
    });
  });

  return win;
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isMinimized()) {
      mainWindow.restore();
    }
    mainWindow.show();
    mainWindow.focus();
  });

  app.on('before-quit', () => {
    isQuitting = true;
    if (mainWindow && !mainWindow.isDestroyed()) {
      void writeWindowState(mainWindow);
    }
  });

  app.whenReady().then(async () => {
    // Initialize Widevine CDM components (provided by castlabs/electron-releases)
    if (components && typeof components.whenReady === 'function') {
      try {
        await components.whenReady();
        if (typeof components.status === 'function') {
          console.log('[Widevine] components ready:', components.status());
        }
      } catch (err) {
        console.warn('[Widevine] components.whenReady() failed:', err);
      }
    }

    const userAgent = configureSession();
    createMainWindow(userAgent);

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createMainWindow(userAgent);
      } else if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.show();
      }
    });
  });

  app.on('window-all-closed', () => {
    if (!IS_MAC) {
      app.quit();
    }
  });
}
