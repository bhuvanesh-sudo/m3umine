import http from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromeCommand } from '../../server/open-browser.js';
import { start } from '../../server/index.js';

const URL_ = 'http://localhost:8787';

test('Windows: opens Chrome as an app window when Chrome is installed', () => {
  const env = { ProgramFiles: 'C:\\Program Files', 'ProgramFiles(x86)': 'C:\\Program Files (x86)', LOCALAPPDATA: 'C:\\Users\\me\\AppData\\Local' };
  const chrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  expect(chromeCommand('win32', env, (p) => p === chrome, URL_)).toEqual({ cmd: chrome, args: [`--app=${URL_}`] });
});

test('Windows: per-user Chrome install is found too', () => {
  const env = { LOCALAPPDATA: 'C:\\Users\\me\\AppData\\Local' };
  const chrome = 'C:\\Users\\me\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe';
  expect(chromeCommand('win32', env, (p) => p === chrome, URL_).cmd).toBe(chrome);
});

test('Windows without Chrome falls back to the default browser', () => {
  expect(chromeCommand('win32', {}, () => false, URL_)).toEqual({ cmd: 'cmd', args: ['/c', 'start', '""', URL_] });
});

test('macOS and Linux', () => {
  expect(chromeCommand('darwin', {}, () => true, URL_)).toEqual({ cmd: 'open', args: ['-na', 'Google Chrome', '--args', `--app=${URL_}`] });
  expect(chromeCommand('linux', {}, (p) => p === '/usr/bin/google-chrome', URL_)).toEqual({ cmd: '/usr/bin/google-chrome', args: [`--app=${URL_}`] });
  expect(chromeCommand('linux', {}, () => false, URL_)).toEqual({ cmd: 'xdg-open', args: [URL_] });
});

test('starting while the helper is already running just opens the window', async () => {
  const busy = http.createServer((_q, r) => r.end());
  await new Promise((r) => busy.listen(0, '0.0.0.0', r));
  const port = busy.address().port;
  const opened = [];
  const res = await start({ port, dataDir: mkdtempSync(join(tmpdir(), 'spl-')), distDir: '/nonexistent', open: true, opener: (u) => opened.push(u), quiet: true });
  expect(res.alreadyRunning).toBe(true);
  expect(opened).toEqual([`http://localhost:${port}`]);
  busy.close();
});

test('a fresh start opens the window once the helper is listening', async () => {
  const opened = [];
  const res = await start({ port: 0, dataDir: mkdtempSync(join(tmpdir(), 'spl-')), distDir: '/nonexistent', open: true, opener: (u) => opened.push(u), quiet: true });
  expect(opened).toEqual([res.url]);
  expect(res.url).toMatch(/^http:\/\/localhost:\d+$/);
  res.server.close();
});

test('with exitWhenClosed, the helper stops after the page closes its live connection', async () => {
  const onIdle = vi.fn();
  const res = await start({ port: 0, dataDir: mkdtempSync(join(tmpdir(), 'spl-')), distDir: '/nonexistent', quiet: true,
    exitWhenClosed: { graceMs: 200, firstClientMs: 60000, onIdle } });
  const ctrl = new AbortController();
  const r = await fetch(`${res.url}/api/alive`, { signal: ctrl.signal });
  expect(r.headers.get('content-type')).toContain('text/event-stream');
  await new Promise((ok) => setTimeout(ok, 400));
  expect(onIdle).not.toHaveBeenCalled();
  ctrl.abort();
  await new Promise((ok) => setTimeout(ok, 600));
  expect(onIdle).toHaveBeenCalledTimes(1);
  res.server.closeAllConnections(); res.server.close();
});
