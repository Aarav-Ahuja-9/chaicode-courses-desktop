import { contextBridge, webFrame } from 'electron';

// Inject standard desktop Chrome environment patch into main world (world 0) before page scripts run
void webFrame.executeJavaScriptInIsolatedWorld(0, [
  {
    code: `
      (function () {
        try {
          // 1. Hide navigator.webdriver
          Object.defineProperty(navigator, 'webdriver', {
            get: function () { return undefined; },
            configurable: true,
          });
        } catch (e) {}

        try {
          // 2. Ensure realistic window.chrome runtime object exists
          if (!window.chrome || typeof window.chrome !== 'object') {
            Object.defineProperty(window, 'chrome', {
              value: {
                runtime: {},
                loadTimes: function () {},
                csi: function () {},
                app: {},
              },
              configurable: true,
              writable: true,
            });
          } else {
            if (!window.chrome.runtime) window.chrome.runtime = {};
            if (typeof window.chrome.loadTimes !== 'function') window.chrome.loadTimes = function () {};
            if (typeof window.chrome.csi !== 'function') window.chrome.csi = function () {};
            if (!window.chrome.app) window.chrome.app = {};
          }
        } catch (e) {}

        try {
          // 3. Reject WebAuthn/passkey prompts immediately so Google falls back to password/2FA
          var rejectPasskey = function () {
            return Promise.reject(
              new DOMException('Passkeys are disabled in ChaiCode Desktop.', 'NotAllowedError')
            );
          };
          if (navigator.credentials) {
            try {
              Object.defineProperty(navigator.credentials, 'get', {
                value: rejectPasskey,
                configurable: true,
                writable: true,
              });
            } catch (e) {}
            try {
              Object.defineProperty(navigator.credentials, 'create', {
                value: rejectPasskey,
                configurable: true,
                writable: true,
              });
            } catch (e) {}
          }
          if (typeof CredentialsContainer !== 'undefined' && CredentialsContainer.prototype) {
            try {
              Object.defineProperty(CredentialsContainer.prototype, 'get', {
                value: rejectPasskey,
                configurable: true,
                writable: true,
              });
            } catch (e) {}
            try {
              Object.defineProperty(CredentialsContainer.prototype, 'create', {
                value: rejectPasskey,
                configurable: true,
                writable: true,
              });
            } catch (e) {}
          }
        } catch (e) {}
      })();
    `,
  },
]);

// Expose minimal read-only metadata bridge to renderer
contextBridge.exposeInMainWorld('chaicodeDesktop', {
  isDesktop: true,
  platform: process.platform,
});

// Tag <html> with the OS platform as early as possible for platform-specific titlebar CSS
const setPlatformAttr = (): void => {
  if (document.documentElement) {
    document.documentElement.dataset.platform = process.platform;
  }
};
setPlatformAttr();
window.addEventListener('DOMContentLoaded', setPlatformAttr, { once: true });
