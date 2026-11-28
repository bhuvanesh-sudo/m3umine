import { createPresence } from '../../server/presence.js';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test('quits once the last window has been gone for the grace period', async () => {
  const onIdle = vi.fn();
  const p = createPresence({ graceMs: 10000, firstClientMs: 120000, onIdle });
  const release = p.connect();
  await vi.advanceTimersByTimeAsync(60000);
  expect(onIdle).not.toHaveBeenCalled();
  release();
  await vi.advanceTimersByTimeAsync(9900);
  expect(onIdle).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(200);
  expect(onIdle).toHaveBeenCalledTimes(1);
});

test('a reload (reconnect within the grace period) keeps it running', async () => {
  const onIdle = vi.fn();
  const p = createPresence({ graceMs: 10000, firstClientMs: 120000, onIdle });
  const r1 = p.connect(); r1();
  await vi.advanceTimersByTimeAsync(3000);
  const r2 = p.connect();
  await vi.advanceTimersByTimeAsync(30000);
  expect(onIdle).not.toHaveBeenCalled();
  r2();
  await vi.advanceTimersByTimeAsync(10100);
  expect(onIdle).toHaveBeenCalledTimes(1);
});

test('stays up while any window (e.g. a TV) is still connected', async () => {
  const onIdle = vi.fn();
  const p = createPresence({ graceMs: 10000, firstClientMs: 120000, onIdle });
  const laptop = p.connect(); p.connect();
  laptop();
  await vi.advanceTimersByTimeAsync(60000);
  expect(onIdle).not.toHaveBeenCalled();
});

test('quits if no window ever connects', async () => {
  const onIdle = vi.fn();
  createPresence({ graceMs: 10000, firstClientMs: 120000, onIdle });
  await vi.advanceTimersByTimeAsync(120100);
  expect(onIdle).toHaveBeenCalledTimes(1);
});

test('releasing twice does not double count', async () => {
  const onIdle = vi.fn();
  const p = createPresence({ graceMs: 1000, firstClientMs: 120000, onIdle });
  const a = p.connect(); p.connect();
  a(); a();
  await vi.advanceTimersByTimeAsync(5000);
  expect(onIdle).not.toHaveBeenCalled();
});
