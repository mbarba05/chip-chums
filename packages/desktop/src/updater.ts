/**
 * Keeps the installed app up to date.
 *
 * Every merge to main publishes a new GitHub Release (see release.yml). The
 * app checks for one when it starts and every hour after that, downloads it
 * in the background, and offers to restart; if you say "Later", it installs
 * when you quit. Nothing happens when running from the repo (`npm start`).
 *
 * The installer isn't code-signed yet, so updates are checked by their
 * SHA-512 (from the release's latest.yml), not by a signature.
 */
import { app, dialog, type BrowserWindow } from 'electron';
import updater from 'electron-updater';

const { autoUpdater } = updater;

/** How often a running app looks for a new version. */
export const CHECK_EVERY_MS = 60 * 60 * 1000;

export function startAutoUpdates(window: () => BrowserWindow | undefined): void {
  if (!app.isPackaged) return;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  // One prompt per downloaded version, even if later checks find it again.
  let offered: string | null = null;

  autoUpdater.on('update-downloaded', (info) => {
    if (offered === info.version) return;
    offered = info.version;
    const options = {
      type: 'info' as const,
      title: 'Update ready',
      message: `Chip Chums ${info.version} is ready.`,
      detail: 'Restart now to play the new version, or later: it installs when you quit.',
      buttons: ['Restart now', 'Later'],
      defaultId: 0,
      cancelId: 1,
    };
    const win = window();
    void (win ? dialog.showMessageBox(win, options) : dialog.showMessageBox(options)).then(
      ({ response }) => {
        if (response === 0) autoUpdater.quitAndInstall();
      },
    );
  });
  // Offline, or GitHub is down: just try again next time.
  autoUpdater.on('error', (error) => console.warn('Update check failed:', error.message));

  const check = () => void autoUpdater.checkForUpdates().catch(() => undefined);
  check();
  setInterval(check, CHECK_EVERY_MS);
}
