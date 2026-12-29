import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { LICENCES } from '../app/src/licences/index.ts';

test('every package that ships has its licence in the app', () => {
  const read = (path: string) => JSON.parse(readFileSync(path, 'utf8')) as { dependencies?: Record<string, string> };
  const names = new Set<string>();
  const add = (name: string) => {
    // jeep-sqlite is the plugin's browser version, and tslib is not in the build. Neither ships.
    if (names.has(name) || name === 'jeep-sqlite' || name === 'tslib') return;
    names.add(name);
    Object.keys(read(`node_modules/${name}/package.json`).dependencies ?? {}).forEach(add);
  };
  Object.keys(read('package.json').dependencies!).forEach(add);
  for (const name of [...names, 'SQLCipher', 'ZIPFoundation', 'ion-ios-filesystem', 'Apache Cordova']) {
    expect(LICENCES[name], name).toMatch(/copyright/i);
  }
});
