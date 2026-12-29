const { execFileSync } = require('child_process');
const path = require('path');

/**
 * Post-pack hook for ChaiCode Desktop:
 * 1. On macOS, applies ad-hoc code signing when CSC_IDENTITY_AUTO_DISCOVERY is disabled.
 * 2. On Windows and macOS, runs CastLabs EVS VMP signing when EVS credentials are set
 *    so Widevine DRM (com.widevine.alpha) passes Verified Media Path checks.
 *
 * @param {import('electron-builder').AfterPackContext} context
 */
exports.default = async function afterPack(context) {
  const isMac = context.electronPlatformName === 'darwin';
  const appName = isMac
    ? `${context.packager.appInfo.productFilename}.app`
    : context.appOutDir;
  const targetPath = isMac ? path.join(context.appOutDir, appName) : context.appOutDir;

  // 1. Optional CastLabs EVS VMP signing (runs before final ad-hoc sign on macOS)
  const hasEvsCreds = Boolean(
    process.env.CASTLABS_EVS_TOKEN ||
      (process.env.EVS_ACCOUNT && process.env.EVS_PASS) ||
      (process.env.EVS_CLIENT_ID && process.env.EVS_CLIENT_SECRET)
  );

  if (hasEvsCreds) {
    console.log(`[after-pack] Signing with CastLabs EVS for Widevine VMP: ${targetPath}`);
    const pythonCmd = process.platform === 'win32' ? 'python' : 'python3';
    try {
      execFileSync(pythonCmd, ['-m', 'castlabs_evs.vmp', 'sign-pkg', targetPath], {
        stdio: 'inherit',
        env: process.env,
      });
    } catch (err) {
      console.warn('[after-pack] CastLabs EVS signing failed:', err.message);
      throw err;
    }
  } else {
    console.log(
      '[after-pack] Skipping CastLabs EVS VMP signing (no CASTLABS_EVS_TOKEN / EVS_ACCOUNT credentials set).'
    );
  }

  // 2. macOS ad-hoc signing so Gatekeeper permits launching unsigned universal builds
  if (isMac) {
    console.log(`[after-pack] Ad-hoc signing macOS app bundle: ${targetPath}`);
    execFileSync('codesign', ['--force', '--deep', '--sign', '-', targetPath], {
      stdio: 'inherit',
    });
  }
};
