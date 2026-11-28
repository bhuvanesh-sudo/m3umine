import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { win32 } from 'node:path';

/** How to open the player as a Chrome app window (no tabs, no address bar), with fallbacks. */
export function chromeCommand(platform, env, exists, url) {
  if (platform === 'win32') {
    const roots = [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA].filter(Boolean);
    const chrome = roots.map((r) => win32.join(r, 'Google', 'Chrome', 'Application', 'chrome.exe')).find(exists);
    return chrome ? { cmd: chrome, args: [`--app=${url}`] } : { cmd: 'cmd', args: ['/c', 'start', '""', url] };
  }
  if (platform === 'darwin') return { cmd: 'open', args: ['-na', 'Google Chrome', '--args', `--app=${url}`] };
  const chrome = ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(exists);
  return chrome ? { cmd: chrome, args: [`--app=${url}`] } : { cmd: 'xdg-open', args: [url] };
}

export function openBrowser(url) {
  const { cmd, args } = chromeCommand(process.platform, process.env, existsSync, url);
  try {
    const child = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true });
    child.on('error', () => console.log(`  Open ${url} in your browser.`));
    child.unref();
  } catch { console.log(`  Open ${url} in your browser.`); }
}
