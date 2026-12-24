import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { pinMediaDependencies } from '../scripts/automatic-release.mjs';

const media = ['mcp-ffmpeg-runtime', 'mcp-extract-video-frames'];

test('release manifests require the locked media versions even over an old npx install', async t => {
  await mkdir('.tmp', { recursive: true });
  const dir = await mkdtemp('.tmp/release-');
  t.after(() => rm(dir, { recursive: true, force: true }));
  const dependencies = { [media[0]]: 'latest', [media[1]]: 'latest', unrelated: 'latest' };
  const pkg = { dependencies };
  const lock = { packages: {
    '': { dependencies },
    'node_modules/mcp-ffmpeg-runtime': { version: '0.1.9' },
    'node_modules/mcp-extract-video-frames': { version: '0.1.8' },
  } };
  const manifest = join(dir, 'package.json');
  const lockfile = join(dir, 'package-lock.json');
  await writeFile(manifest, JSON.stringify(pkg));
  await writeFile(lockfile, JSON.stringify(lock));
  await pinMediaDependencies(dir, structuredClone(pkg), media);
  const expected = { [media[0]]: '0.1.9', [media[1]]: '0.1.8', unrelated: 'latest' };
  assert.deepEqual(JSON.parse(await readFile(manifest)).dependencies, expected);
  assert.deepEqual(JSON.parse(await readFile(lockfile)).packages[''].dependencies, expected);

  for (const version of [undefined, 'latest', '^0.1.8']) {
    lock.packages['node_modules/mcp-extract-video-frames'].version = version;
    await writeFile(manifest, JSON.stringify(pkg));
    await writeFile(lockfile, JSON.stringify(lock));
    await assert.rejects(pinMediaDependencies(dir, structuredClone(pkg), media), /mcp-extract-video-frames/);
    assert.deepEqual(JSON.parse(await readFile(manifest)), pkg);
  }
});
