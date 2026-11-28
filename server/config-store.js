import { readFileSync, writeFileSync, renameSync, mkdirSync, copyFileSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomInt } from 'node:crypto';

const defaults = () => ({
  pin: String(randomInt(0, 1_000_000)).padStart(6, '0'),
  playlists: [], favorites: [], lastChannel: null, failed: {},
});

/** JSON settings file owned by the helper. Writes are atomic (tmp + rename). */
export function createStore(file) {
  mkdirSync(dirname(file), { recursive: true });
  let data;
  let dirty = false;
  if (existsSync(file)) {
    try {
      data = { ...defaults(), ...JSON.parse(readFileSync(file, 'utf8')) };
    } catch {
      copyFileSync(file, file + '.bak');
      data = defaults(); dirty = true;
    }
  } else { data = defaults(); dirty = true; }

  const write = () => {
    writeFileSync(file + '.tmp', JSON.stringify(data, null, 2));
    renameSync(file + '.tmp', file);
  };
  if (dirty) write();

  let chain = Promise.resolve();
  return {
    get: () => data,
    update(fn) {
      chain = chain.then(() => { fn(data); write(); return data; });
      return chain;
    },
  };
}
